import {
  type Actor,
  type OutlineItem,
  type Part,
  type PassSummary,
  type Step,
  type WritingEvent,
  type WritingSession,
  type WritingTab,
  InvalidInput,
  InvalidSpecFile,
  lintSpec,
  NotAllowed,
  NotFound,
  SPEC_OUTLINE,
  WritingConflict,
  WrongStatus,
} from "@specline/contract";
import { diffBlocks, IMPLEMENTATION_MARKER, INSTRUCTIONS_MARKER, parseSpecFile, sectionKey, SpecFileError, summarise } from "@specline/markdown";
import { and, desc, eq, gt, inArray, isNotNull, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { Db, query, schema, transaction } from "./db/index.ts";
import {
  type DocumentRow,
  addRevision,
  findDocument,
  findDocumentToMove,
  findParent,
  insertFirstRevision,
  mayManage,
  parse,
  record,
  STALLED_MINUTES,
  uniqueSlug,
} from "./documents.ts";

const { documents, events, members, sections, revisions, writingSessions, writingPasses } = schema;

type SessionRow = typeof writingSessions.$inferSelect;

const PARTS: readonly Part[] = ["design", "implementation", "instructions"];
const MAX_TABS = 30;
const MAX_PASSES = 50;
const MAX_INTENT = 200;
/** A step report this soon after the last one for the same session is dropped. */
const STEP_THROTTLE_SECONDS = 5;
const TIMELINE = 50;

/** How the session, its events and the UI name a tab: unique across parts, where a key alone is not. */
const tabId = (tab: { part: Part; key: string }) => `${tab.part}/${tab.key}`;

const counts = (s: PassSummary) => `+${s.added} ~${s.changed} −${s.removed}`;

// ---------- Checks ----------

/** The key a tab with this title gets, after checking the title is one its part allows. */
const tabKey = (type: "spec" | "research", part: Part, title: string) => {
  if (part === "instructions") return Effect.succeed("instructions");
  const name = title.trim();
  if (!name) return Effect.fail(new InvalidInput({ reason: "Every tab needs a title." }));
  const allowed: readonly string[] = SPEC_OUTLINE[part];
  if (type === "spec" && !allowed.includes(name)) {
    const label = part === "design" ? "Design" : "Implementation";
    return Effect.fail(new InvalidInput({ reason: `${label} has no tab "${name}". Its tabs are ${allowed.join(", ")}.` }));
  }
  return Effect.succeed(sectionKey(name));
};

/** The open session on a document, which must be the actor's own: the same person and the same agent connection. */
const ownSession = (actor: Actor, document: DocumentRow) =>
  Effect.gen(function* () {
    const [session] = yield* query((db) => db.select().from(writingSessions).where(eq(writingSessions.documentId, document.id)));
    if (!session) {
      return yield* new WrongStatus({ status: document.status, reason: `Nobody is writing ${document.slug}. Call start_writing first.` });
    }
    if (session.memberId !== actor.memberId || session.clientName !== actor.clientName) {
      return yield* new NotAllowed({ reason: `${session.clientName ?? "Another agent"} is writing ${document.slug}. Only it can send tabs.` });
    }
    return session;
  });

/** The tab's latest pass, if it has one. */
const latestPass = (sessionId: string, part: Part, key: string) =>
  query((db) =>
    db
      .select()
      .from(writingPasses)
      .where(and(eq(writingPasses.sessionId, sessionId), eq(writingPasses.part, part), eq(writingPasses.key, key)))
      .orderBy(desc(writingPasses.number))
      .limit(1),
  ).pipe(Effect.map((rows) => rows[0] ?? null));

/** The live revision a rewrite is compared with: the approved one, else the latest. */
const liveRevisionId = (document: DocumentRow) => document.approvedRevisionId ?? document.latestRevisionId;

/** The tabs of the live revision, in order: what a rewrite starts from and keeps unless the agent changes it. */
const liveTabs = (document: DocumentRow) => {
  const revisionId = liveRevisionId(document);
  if (!revisionId) return Effect.succeed([]);
  return query((db) =>
    db
      .select({ part: sections.part, key: sections.key, title: sections.title, markdown: sections.markdown, position: sections.position })
      .from(sections)
      .where(eq(sections.revisionId, revisionId)),
  ).pipe(Effect.map((rows) => rows.sort((a, b) => PARTS.indexOf(a.part) - PARTS.indexOf(b.part) || a.position - b.position)));
};

/** One tab as a file the parser reads, so a tab is checked and keyed exactly as it will be when the spec is saved. */
const tabFile = (session: SessionRow, part: Part, title: string, markdown: string) => {
  const marker = part === "implementation" ? `${IMPLEMENTATION_MARKER}\n\n` : part === "instructions" ? `${INSTRUCTIONS_MARKER}\n\n` : "";
  const heading = part === "instructions" ? "" : `# ${title.trim()}\n\n`;
  return `${frontmatterBlock(session.frontmatter)}\n${marker}${heading}${markdown.trim()}\n`;
};

const frontmatterBlock = (front: SessionRow["frontmatter"]) =>
  [
    "---",
    `title: ${JSON.stringify(front.title)}`,
    front.summary ? `summary: ${JSON.stringify(front.summary)}` : null,
    front.type ? `type: ${front.type}` : null,
    front.parent ? `parent: ${JSON.stringify(front.parent)}` : null,
    "---",
  ]
    .filter((line) => line !== null)
    .join("\n");

/** Where a tab goes when the agent writes one its outline does not have: after the last tab of its part. */
const placeTab = (outline: ReadonlyArray<OutlineItem>, item: OutlineItem): OutlineItem[] => {
  const rank = PARTS.indexOf(item.part);
  let at = 0;
  outline.forEach((existing, i) => {
    if (PARTS.indexOf(existing.part) <= rank) at = i + 1;
  });
  return [...outline.slice(0, at), item, ...outline.slice(at)];
};

/** Tabs whose order among the tabs both outlines have changed: those outside the longest common order. */
const movedTabs = (before: ReadonlyArray<string>, after: ReadonlyArray<string>) => {
  const common = new Set(before.filter((id) => after.includes(id)));
  const a = before.filter((id) => common.has(id));
  const b = after.filter((id) => common.has(id));
  const table = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) table[i]![j] = a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
  const kept = new Set<string>();
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) {
      kept.add(a[i]!);
      i++;
      j++;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) i++;
    else j++;
  }
  return b.filter((id) => !kept.has(id));
};

// ---------- Starting ----------

export interface StartWritingInput {
  title: string;
  summary?: string;
  type?: "spec" | "research";
  parent?: string;
  /** A spec to rewrite. Without it, a new spec is created. */
  document?: string;
}

/**
 * Opens a writing session. With no `document`, creates the spec in status Writing, with no revision
 * until the agent finishes. With one, rewrites that spec: it keeps its status and live revision
 * meanwhile, and the outline starts as the live revision's tabs, so the agent sends only the tabs it
 * changes. The same agent connection asking again gets its session back.
 */
export const startWriting = (actor: Actor, input: StartWritingInput) =>
  transaction(
    Effect.gen(function* () {
      const title = input.title.trim();
      if (!title) return yield* new InvalidInput({ reason: "A spec needs a title." });
      const parent = input.parent ? yield* findParent(actor, input.parent) : null;

      if (input.document) {
        const document = yield* findDocumentToMove(actor, input.document);
        if (document.status === "rejected") {
          return yield* new WrongStatus({ status: document.status, reason: "This document was rejected. A person has to reopen it first." });
        }
        const [existing] = yield* query((db) => db.select().from(writingSessions).where(eq(writingSessions.documentId, document.id)));
        if (existing) {
          if (existing.memberId === actor.memberId && existing.clientName === actor.clientName) {
            return { id: document.id, slug: document.slug, rewrite: document.latestRevisionId !== null, resumed: true };
          }
          return yield* new WritingConflict({ client: existing.clientName ?? "Another agent", startedAt: existing.startedAt.toISOString() });
        }
        const [currentParent] = document.parentId
          ? yield* query((db) => db.select({ slug: documents.slug }).from(documents).where(eq(documents.id, document.parentId!)))
          : [];
        const live = yield* liveTabs(document);
        yield* query((db) =>
          db.insert(writingSessions).values({
            documentId: document.id,
            memberId: actor.memberId,
            clientName: actor.clientName,
            outline: live.map((tab) => ({ part: tab.part, key: tab.key, title: tab.title, intent: "" })),
            frontmatter: {
              title,
              summary: input.summary ?? document.summary,
              type: input.type ?? document.type,
              ...((parent?.slug ?? currentParent?.slug) ? { parent: parent?.slug ?? currentParent!.slug } : {}),
            },
          }),
        );
        yield* record(actor, document.id, "writing_started");
        return { id: document.id, slug: document.slug, rewrite: document.latestRevisionId !== null, resumed: false };
      }

      const slug = yield* uniqueSlug(actor, title);
      const db = yield* Db;
      const [document] = yield* Effect.promise(() =>
        db
          .insert(documents)
          .values({
            workspaceId: actor.workspaceId,
            slug,
            title,
            summary: input.summary ?? "",
            type: input.type ?? "spec",
            status: "writing",
            parentId: parent?.id ?? null,
            ownerId: actor.memberId,
          })
          .returning(),
      );
      yield* query((db) =>
        db.insert(writingSessions).values({
          documentId: document!.id,
          memberId: actor.memberId,
          clientName: actor.clientName,
          frontmatter: { title, ...(input.summary ? { summary: input.summary } : {}), type: input.type ?? "spec", ...(parent ? { parent: parent.slug } : {}) },
        }),
      );
      yield* record(actor, document!.id, "writing_started");
      return { id: document!.id, slug, rewrite: false, resumed: false };
    }),
  );

// ---------- Outline ----------

export interface OutlineInput {
  part: Part;
  title: string;
  intent: string;
}

/**
 * Replaces the outline. Tabs already written, or in a rewrite's live revision, that the new outline
 * leaves out stay in it, marked removed, so people can see what was taken out; they are left out of
 * the finished spec.
 */
export const setOutline = (actor: Actor, idOrSlug: string, tabs: ReadonlyArray<OutlineInput>) =>
  transaction(
    Effect.gen(function* () {
      const document = yield* findDocumentToMove(actor, idOrSlug);
      const session = yield* ownSession(actor, document);
      if (tabs.length === 0) return yield* new InvalidInput({ reason: "An outline needs at least one tab." });
      if (tabs.length > MAX_TABS) return yield* new InvalidInput({ reason: `An outline can have at most ${MAX_TABS} tabs.` });
      const type = session.frontmatter.type ?? "spec";

      const next: OutlineItem[] = [];
      for (const tab of tabs) {
        const key = yield* tabKey(type, tab.part, tab.title);
        const intent = tab.intent.trim();
        if (intent.length > MAX_INTENT) {
          return yield* new InvalidInput({ reason: `The intent for "${tab.title}" is too long. Say it in at most ${MAX_INTENT} characters.` });
        }
        if (next.some((item) => item.part === tab.part && item.key === key)) {
          return yield* new InvalidInput({ reason: `The outline has "${tab.title}" twice.` });
        }
        next.push({ part: tab.part, key, title: tab.part === "instructions" ? "Instructions" : tab.title.trim(), intent });
      }
      const ordered = [...next].sort((a, b) => PARTS.indexOf(a.part) - PARTS.indexOf(b.part));

      // Written tabs, and the live revision's tabs, that the new outline drops stay, marked removed.
      const passes = yield* query((db) =>
        db.selectDistinct({ part: writingPasses.part, key: writingPasses.key }).from(writingPasses).where(eq(writingPasses.sessionId, session.id)),
      );
      const written = [...passes, ...(yield* liveTabs(document))];
      let outline = ordered;
      for (const old of session.outline) {
        const kept = outline.some((item) => tabId(item) === tabId(old));
        if (!kept && written.some((w) => tabId(w) === tabId(old))) outline = placeTab(outline, { ...old, removed: true });
      }

      const live = (items: ReadonlyArray<OutlineItem>) => items.filter((item) => !item.removed).map(tabId);
      const title = new Map([...session.outline, ...outline].map((item) => [tabId(item), item.title]));
      const before = live(session.outline);
      const after = live(outline);
      const added = after.filter((id) => !before.includes(id));
      const removed = before.filter((id) => !after.includes(id));
      const moved = movedTabs(before, after);

      yield* query((db) =>
        db
          .update(writingSessions)
          .set({ outline, previousOutline: session.outline, step: "outlining", note: `Outlining ${after.length} tabs`, activeAt: new Date() })
          .where(eq(writingSessions.id, session.id)),
      );
      const names = (ids: string[]) => ids.map((id) => title.get(id)).join(", ");
      const detail = [added.length ? `Added ${names(added)}` : null, moved.length ? `Moved ${names(moved)}` : null, removed.length ? `Removed ${names(removed)}` : null]
        .filter(Boolean)
        .join(" · ");
      yield* record(actor, document.id, "outline_changed", detail || "Outline unchanged", { step: "outlining" });
      return { outline, added: added.map((id) => title.get(id)!), moved: moved.map((id) => title.get(id)!), removed: removed.map((id) => title.get(id)!) };
    }),
  );

// ---------- Writing a tab ----------

export interface SectionInput {
  part: Part;
  title: string;
  markdown: string;
}

/**
 * Saves one tab as a new pass. Its marks compare it with the tab's previous pass, or, for a
 * rewrite's first pass, with that tab in the live revision. Sending the same text again saves nothing.
 */
export const writeSection = (actor: Actor, idOrSlug: string, input: SectionInput) =>
  transaction(
    Effect.gen(function* () {
      const document = yield* findDocumentToMove(actor, idOrSlug);
      const session = yield* ownSession(actor, document);
      const type = session.frontmatter.type ?? "spec";
      yield* tabKey(type, input.part, input.title);

      const file = tabFile(session, input.part, input.title, input.markdown);
      const parsed = yield* Effect.try({
        try: () => parseSpecFile(file),
        catch: (error) => new InvalidSpecFile({ reason: error instanceof SpecFileError ? error.message : String(error) }),
      });
      if (parsed.sections.length !== 1 || parsed.sections[0]!.part !== input.part) {
        const extra = parsed.sections.find((s) => s.title !== input.title.trim());
        return yield* new InvalidSpecFile({
          reason: `Send one tab at a time.${extra ? ` The text has its own top-level heading "${extra.title}";` : ""} use ## for headings inside a tab.`,
        });
      }
      const section = parsed.sections[0]!;
      const title = section.title;
      const markdown = section.markdown;

      const latest = yield* latestPass(session.id, section.part, section.key);
      if (latest && latest.markdown === markdown) {
        return { unchanged: true as const, title, number: latest.number, summary: latest.summary, notes: [] as string[] };
      }
      if (latest && latest.number >= MAX_PASSES) {
        return yield* new InvalidInput({ reason: `"${title}" has been sent ${MAX_PASSES} times. Finish the spec, then start a new rewrite.` });
      }

      let baseline = latest?.markdown ?? null;
      const revisionId = liveRevisionId(document);
      if (!latest && revisionId) {
        const [live] = yield* query((db) =>
          db
            .select({ markdown: sections.markdown })
            .from(sections)
            .where(and(eq(sections.revisionId, revisionId), eq(sections.part, section.part), eq(sections.key, section.key))),
        );
        baseline = live?.markdown ?? null;
      }
      const summary = summarise(diffBlocks(baseline, markdown));
      const number = (latest?.number ?? 0) + 1;
      yield* query((db) => db.insert(writingPasses).values({ sessionId: session.id, part: section.part, key: section.key, number, markdown, summary }));

      const id = tabId(section);
      const known = session.outline.some((item) => tabId(item) === id);
      const outline = known
        ? session.outline.map((item) => (tabId(item) === id ? { part: item.part, key: item.key, title: item.title, intent: item.intent } : item))
        : placeTab(session.outline, { part: section.part, key: section.key, title, intent: "" });
      const step: Step = baseline === null ? "writing" : "revising";
      const note = `${baseline === null ? "Writing" : "Revising"} ${title}`;
      yield* query((db) =>
        db
          .update(writingSessions)
          .set({ outline, step, sectionKey: id, note, activeAt: new Date() })
          .where(eq(writingSessions.id, session.id)),
      );
      yield* record(actor, document.id, "pass", `${note} · ${counts(summary)}`, { step, sectionKey: id });
      return { unchanged: false as const, title, number, summary, notes: lintSpec(file) };
    }),
  );

// ---------- Progress ----------

/**
 * An agent says what it is doing. Shown on the dashboard for a few minutes, and, while it writes a
 * spec, as the session's step, tab and note. A step report within seconds of the last one is dropped.
 */
export const reportProgress = (actor: Actor, idOrSlug: string, text: string, step?: Step, section?: string) =>
  Effect.gen(function* () {
    const document = yield* findDocument(actor, idOrSlug);
    const [session] = yield* query((db) => db.select().from(writingSessions).where(eq(writingSessions.documentId, document.id)));
    const note = text.slice(0, 120);

    if (session && step) {
      const [recent] = yield* query((db) =>
        db
          .select({ id: events.id })
          .from(events)
          .where(
            and(
              eq(events.documentId, document.id),
              eq(events.kind, "progress"),
              isNotNull(events.step),
              gt(events.createdAt, sql`now() - make_interval(secs => ${STEP_THROTTLE_SECONDS})`),
            ),
          )
          .limit(1),
      );
      if (recent) return { id: document.id, dropped: true };
    }

    // A section names a tab by title, key or part/key; in a session it resolves against the outline.
    const wanted = section?.trim().toLowerCase();
    const tab = wanted
      ? session?.outline.find((item) => tabId(item) === wanted || item.key === wanted || item.title.toLowerCase() === wanted)
      : undefined;
    const sectionKey = tab ? tabId(tab) : (wanted ?? null);

    yield* record(actor, document.id, "progress", note, { step: step ?? null, sectionKey });
    if (session && session.memberId === actor.memberId && session.clientName === actor.clientName) {
      yield* query((db) =>
        db
          .update(writingSessions)
          .set({ ...(step ? { step } : {}), ...(tab ? { sectionKey } : {}), note, activeAt: new Date() })
          .where(eq(writingSessions.id, session.id)),
      );
    }
    return { id: document.id, dropped: false };
  });

// ---------- Finishing ----------

/**
 * Turns the session into a revision: the latest pass of every tab still in the outline, in outline
 * order. In a rewrite, a tab the agent did not send keeps its text from the live revision. Tabs with
 * neither are left out and listed. A new spec gets revision 1 and becomes a draft; a rewrite becomes
 * the next revision. A file the parser refuses keeps the session.
 */
export const finishWriting = (actor: Actor, idOrSlug: string) =>
  transaction(
    Effect.gen(function* () {
      const document = yield* findDocumentToMove(actor, idOrSlug);
      const session = yield* ownSession(actor, document);
      const passes = yield* query((db) =>
        db
          .selectDistinctOn([writingPasses.part, writingPasses.key], { part: writingPasses.part, key: writingPasses.key, markdown: writingPasses.markdown })
          .from(writingPasses)
          .where(eq(writingPasses.sessionId, session.id))
          .orderBy(writingPasses.part, writingPasses.key, desc(writingPasses.number)),
      );
      const live = yield* liveTabs(document);
      const text = new Map([...live, ...passes].map((p) => [tabId(p), p.markdown]));
      const items = session.outline.filter((item) => !item.removed).sort((a, b) => PARTS.indexOf(a.part) - PARTS.indexOf(b.part));
      const included = items.filter((item) => text.has(tabId(item)));
      const skipped = items.filter((item) => !text.has(tabId(item))).map((item) => item.title);
      if (included.length === 0) {
        return yield* new InvalidInput({ reason: "No tab is written yet. Send at least one with write_section." });
      }

      const body: string[] = [];
      let part: Part = "design";
      for (const item of included) {
        if (item.part !== part) {
          part = item.part;
          body.push(part === "implementation" ? IMPLEMENTATION_MARKER : INSTRUCTIONS_MARKER);
        }
        body.push(item.part === "instructions" ? text.get(tabId(item))! : `# ${item.title}\n\n${text.get(tabId(item))!}`);
      }
      const markdown = `${frontmatterBlock(session.frontmatter)}\n\n${body.join("\n\n")}\n`;

      let result: { revision: number; status: DocumentRow["status"]; state: string };
      if (document.latestRevisionId === null) {
        const { file, frontmatter } = yield* parse(markdown);
        const parent = frontmatter.parent ? yield* findParent(actor, frontmatter.parent) : null;
        const db = yield* Db;
        yield* insertFirstRevision(db, { documentId: document.id, actor, source: markdown, file });
        yield* query((db) =>
          db
            .update(documents)
            .set({
              title: frontmatter.title,
              summary: frontmatter.summary ?? "",
              type: frontmatter.type ?? "spec",
              parentId: parent?.id ?? null,
              status: "draft",
              updatedAt: new Date(),
            })
            .where(eq(documents.id, document.id)),
        );
        yield* record(actor, document.id, "created");
        result = { revision: 1, status: "draft", state: "draft" };
      } else {
        const saved = yield* addRevision(actor, document, markdown);
        result = { revision: saved.revision, status: document.status === "in_review" ? "in_progress" : document.status, state: saved.state };
      }

      yield* query((db) => db.delete(writingSessions).where(eq(writingSessions.id, session.id)));
      yield* record(actor, document.id, "writing_finished", `Revision ${result.revision}`);
      return { id: document.id, slug: document.slug, ...result, skipped };
    }),
  );

/**
 * Stops a session without saving it. People only, the owner or an admin. A spec that has no revision
 * is deleted with it; a rewrite leaves the live revision as it was.
 */
export const discardWriting = (actor: Actor, idOrSlug: string) =>
  transaction(
    Effect.gen(function* () {
      if (actor.viaAgent) return yield* new NotAllowed({ reason: "Agents cannot discard writing. A person has to do that." });
      const document = yield* findDocumentToMove(actor, idOrSlug);
      if (!mayManage(actor, document)) return yield* new NotAllowed({ reason: "Only the document's owner or an admin can discard writing." });
      const [session] = yield* query((db) => db.select({ id: writingSessions.id }).from(writingSessions).where(eq(writingSessions.documentId, document.id)));
      if (!session) return yield* new NotFound({ what: "writing session", id: document.slug });
      if (document.latestRevisionId === null) {
        yield* query((db) => db.update(documents).set({ parentId: null }).where(eq(documents.parentId, document.id)));
        yield* query((db) => db.delete(documents).where(eq(documents.id, document.id)));
        return { deleted: true };
      }
      yield* query((db) => db.delete(writingSessions).where(eq(writingSessions.id, session.id)));
      yield* record(actor, document.id, "writing_discarded");
      return { deleted: false };
    }),
  );

// ---------- Reading ----------

const STEPS: ReadonlyArray<string> = ["researching", "outlining", "writing", "revising", "checking", "waiting"];
const COUNTS = /\+(\d+) ~(\d+) −(\d+)$/;

/** The session an agent is writing on a document, as the spec page watches it, or null when there is none. */
export const getWriting = (actor: Actor, idOrSlug: string) =>
  Effect.gen(function* () {
    const document = yield* findDocument(actor, idOrSlug);
    const [row] = yield* query((db) =>
      db
        .select({ session: writingSessions, agent: { id: members.id, name: members.name }, stalled: sql<boolean>`${writingSessions.activeAt} < now() - make_interval(mins => ${STALLED_MINUTES})` })
        .from(writingSessions)
        .innerJoin(members, eq(members.id, writingSessions.memberId))
        .where(eq(writingSessions.documentId, document.id)),
    );
    if (!row) return null;
    const { session } = row;

    // Each tab's latest pass and the one before it, which is what the latest is compared with.
    const recent = yield* query((db) =>
      db
        .select({
          part: writingPasses.part,
          key: writingPasses.key,
          number: writingPasses.number,
          markdown: writingPasses.markdown,
          summary: writingPasses.summary,
          writtenAt: writingPasses.writtenAt,
          rank: sql<number>`row_number() over (partition by ${writingPasses.part}, ${writingPasses.key} order by ${writingPasses.number} desc)`.as("rank"),
        })
        .from(writingPasses)
        .where(eq(writingPasses.sessionId, session.id)),
    );
    const latest = new Map(recent.filter((p) => Number(p.rank) === 1).map((p) => [tabId(p), p]));
    const previous = new Map(recent.filter((p) => Number(p.rank) === 2).map((p) => [tabId(p), p.markdown]));

    const revisionId = liveRevisionId(document);
    const [live, liveSections] = revisionId
      ? yield* Effect.all([
          query((db) => db.select({ number: revisions.number }).from(revisions).where(eq(revisions.id, revisionId))),
          query((db) => db.select({ part: sections.part, key: sections.key, markdown: sections.markdown }).from(sections).where(eq(sections.revisionId, revisionId))),
        ])
      : [[], []];
    const liveText = new Map(liveSections.map((s) => [tabId(s), s.markdown]));
    const liveNumber = live[0]?.number ?? null;

    const tabs: WritingTab[] = session.outline.map((item) => {
      const pass = latest.get(tabId(item));
      if (!pass) return { ...item, pass: null, kept: liveText.get(tabId(item)) ?? null };
      const fromRevision = pass.number === 1 && liveNumber !== null;
      return {
        ...item,
        pass: {
          number: pass.number,
          markdown: pass.markdown,
          writtenAt: pass.writtenAt.toISOString(),
          summary: pass.summary,
          baseline: pass.number > 1 ? (previous.get(tabId(item)) ?? null) : fromRevision ? (liveText.get(tabId(item)) ?? null) : null,
          baselineRevision: fromRevision ? liveNumber : null,
        },
        kept: null,
      };
    });

    const timeline = yield* query((db) =>
      db
        .select({ kind: events.kind, step: events.step, sectionKey: events.sectionKey, detail: events.detail, at: events.createdAt })
        .from(events)
        .where(and(eq(events.documentId, document.id), inArray(events.kind, ["progress", "pass", "outline_changed"]), sql`${events.createdAt} >= ${session.startedAt}`))
        .orderBy(desc(events.createdAt))
        .limit(TIMELINE),
    );
    const view: WritingSession = {
      documentId: document.id,
      rewrite: document.latestRevisionId !== null,
      liveRevisionNumber: liveNumber,
      frontmatter: session.frontmatter,
      tabs,
      previousOutline: session.previousOutline,
      step: session.step,
      sectionKey: session.sectionKey,
      note: session.note,
      agent: row.agent,
      clientName: session.clientName,
      startedAt: session.startedAt.toISOString(),
      activeAt: session.activeAt.toISOString(),
      stalled: row.stalled,
      events: timeline.map((event): WritingEvent => {
        const match = event.kind === "pass" ? COUNTS.exec(event.detail ?? "") : null;
        return {
          kind: event.kind as WritingEvent["kind"],
          step: event.step && STEPS.includes(event.step) ? (event.step as Step) : null,
          sectionKey: event.sectionKey,
          detail: (event.detail ?? "").replace(/ · [+~−\d ]+$/, ""),
          summary: match ? { added: Number(match[1]), changed: Number(match[2]), removed: Number(match[3]) } : null,
          at: event.at.toISOString(),
        };
      }),
      mayDiscard: !actor.viaAgent && mayManage(actor, document),
    };
    return view;
  });
