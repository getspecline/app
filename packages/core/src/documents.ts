import {
  type Actor,
  type Decision,
  type DocumentSummary,
  type DocumentView,
  type Move,
  type Part,
  type Priority,
  type RevisionInfo,
  type SearchHit,
  type TreeNode,
  AlreadyDecided,
  Frontmatter,
  InvalidInput,
  InvalidSpecFile,
  NotAllowed,
  NotFound,
  WrongStatus,
} from "@specline/contract";
import { type SpecFile, reviewedSource, parseSpecFile, SpecFileError } from "@specline/markdown";
import { and, desc, eq, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { type Database, Db, query, schema, transaction } from "./db/index.ts";
import { notify } from "./notifications.ts";

const { documents, documentReviewers, revisions, sections, reviews, events, members, commentThreads, comments, notifications, writingSessions } = schema;
/** How long an agent's progress note shows on the dashboard. */
const ACTIVITY_MINUTES = 10;
/** A writing session with no call from its agent for this long reads as stalled. */
export const STALLED_MINUTES = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------- Reading a spec file ----------

interface ParsedSpec {
  file: SpecFile;
  frontmatter: Frontmatter;
}

export const parse = (markdown: string): Effect.Effect<ParsedSpec, InvalidSpecFile> =>
  Effect.gen(function* () {
    const file = yield* Effect.try({
      try: () => parseSpecFile(markdown),
      catch: (error) => new InvalidSpecFile({ reason: error instanceof SpecFileError ? error.message : String(error) }),
    });
    const frontmatter = yield* Schema.decodeUnknownEffect(Frontmatter)(file.frontmatter).pipe(
      Effect.mapError(
        (issue) => new InvalidSpecFile({ reason: `The frontmatter is not valid: ${String(issue)}. It needs at least a title.` }),
      ),
    );
    return { file, frontmatter };
  });

/** The parent named in the frontmatter, in the actor's workspace. An unknown one is a mistake in the file, so say how to fix it. */
export const findParent = (actor: Actor, slug: string) =>
  findDocument(actor, slug).pipe(
    Effect.catchTag("NotFound", () =>
      Effect.fail(
        new InvalidSpecFile({
          reason: `There is no document "${slug}" to put this under. Use get_tree to find the right parent's slug, or leave \`parent\` out to put this at the top.`,
        }),
      ),
    ),
  );

export const slugify = (title: string) =>
  title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "document";

// ---------- Lookups ----------

export type DocumentRow = typeof documents.$inferSelect;

/** The actor's workspace's documents. Every read of `documents` goes through this. */
const inWorkspace = (actor: Actor) => eq(documents.workspaceId, actor.workspaceId);

/** A document of the actor's workspace by id or slug. One elsewhere does not match, so it is not found. */
const matching = (actor: Actor, idOrSlug: string) =>
  and(inWorkspace(actor), UUID.test(idOrSlug) ? or(eq(documents.id, idOrSlug), eq(documents.slug, idOrSlug)) : eq(documents.slug, idOrSlug));

/** Finds a document of the actor's workspace by id or slug. */
export const findDocument = (actor: Actor, idOrSlug: string) =>
  query((db) => db.select().from(documents).where(matching(actor, idOrSlug))).pipe(
    Effect.flatMap((rows) => (rows[0] ? Effect.succeed(rows[0]) : Effect.fail(new NotFound({ what: "document", id: idOrSlug })))),
  );

/**
 * Finds a document to change its state, and locks its row until the transaction ends. Every state
 * move reads the document this way first, so two moves on one document run one after the other.
 */
export const findDocumentToMove = (actor: Actor, idOrSlug: string) =>
  query((db) => db.select().from(documents).where(matching(actor, idOrSlug)).for("no key update")).pipe(
    Effect.flatMap((rows) => (rows[0] ? Effect.succeed(rows[0]) : Effect.fail(new NotFound({ what: "document", id: idOrSlug })))),
  );

/** A slug no document of the actor's workspace has. Another workspace may have the same one. */
export const uniqueSlug = (actor: Actor, title: string) =>
  Effect.gen(function* () {
    const base = slugify(title);
    const taken = yield* query((db) =>
      db
        .select({ slug: documents.slug })
        .from(documents)
        .where(and(inWorkspace(actor), or(eq(documents.slug, base), sql`${documents.slug} like ${`${base}-%`}`))),
    );
    const used = new Set(taken.map((row) => row.slug));
    if (!used.has(base)) return base;
    let n = 2;
    while (used.has(`${base}-${n}`)) n++;
    return `${base}-${n}`;
  });

export const insertRevision = (
  db: Database,
  input: { documentId: string; number: number; actor: Actor; source: string; state: RevisionInfo["state"]; file: SpecFile },
) =>
  Effect.promise(async () => {
    const [revision] = await db
      .insert(revisions)
      .values({
        documentId: input.documentId,
        number: input.number,
        authorId: input.actor.memberId,
        viaAgent: input.actor.viaAgent,
        clientName: input.actor.clientName,
        source: input.source,
        state: input.state,
      })
      .returning();
    await db.insert(sections).values(input.file.sections.map((s) => ({ ...s, revisionId: revision!.id })));
    return revision!;
  });

export const record = (
  actor: Actor,
  documentId: string,
  kind: string,
  detail: string | null = null,
  extra: { step?: string | null; sectionKey?: string | null } = {},
) => query((db) => db.insert(events).values({ documentId, actorId: actor.memberId, viaAgent: actor.viaAgent, kind, detail, ...extra }));

/** The owner or an admin may move a document between states. An agent counts as the person it works for. */
export const mayManage = (actor: Actor, document: Pick<DocumentRow, "ownerId">) => document.ownerId === actor.memberId || actor.role === "admin";

/**
 * The state changes a person may make from the spec page now. Agents and bystanders get none. An
 * approved document offers a review only of a newer revision nobody rejected.
 */
export const movesFor = (
  actor: Actor | null,
  document: Pick<DocumentRow, "ownerId" | "status" | "latestRevisionId" | "approvedRevisionId">,
  latestState: RevisionInfo["state"] | null,
): Move[] => {
  if (!actor || actor.viaAgent || !mayManage(actor, document)) return [];
  switch (document.status) {
    case "writing":
      return [];
    case "draft":
    case "in_progress":
      return ["request_review", "reject"];
    case "in_review":
      return ["withdraw", "reject"];
    case "rejected":
      return ["reopen"];
    case "approved":
      return document.latestRevisionId === document.approvedRevisionId || latestState === "rejected" ? [] : ["request_review"];
  }
};

/** For moves only a person may make, and only on a document they own or as an admin. */
const managerOnly = (actor: Actor, document: DocumentRow, what: string) =>
  actor.viaAgent
    ? Effect.fail(new NotAllowed({ reason: `Agents cannot ${what}. A person has to do that.` }))
    : mayManage(actor, document)
      ? Effect.void
      : Effect.fail(new NotAllowed({ reason: `Only the document's owner or an admin can ${what}.` }));

/**
 * Sets a document's status. Callers lock the row when they read it, so the status cannot have
 * changed since; the condition only catches a caller that forgot to.
 */
const moveStatus = (document: DocumentRow, status: DocumentRow["status"]) =>
  Effect.gen(function* () {
    const moved = yield* query((db) =>
      db
        .update(documents)
        .set({ status, updatedAt: new Date() })
        .where(and(eq(documents.id, document.id), eq(documents.status, document.status)))
        .returning({ id: documents.id }),
    );
    if (moved.length === 0) {
      return yield* new WrongStatus({ status: document.status, reason: "Someone changed this document just now. Reload it and try again." });
    }
  });

/** Ends a review nobody finished: the pending reviews go, and so do the unread requests for them. */
const endReview = (documentId: string, revisionId: string) =>
  Effect.gen(function* () {
    yield* query((db) => db.delete(reviews).where(and(eq(reviews.revisionId, revisionId), eq(reviews.decision, "pending"))));
    yield* query((db) =>
      db
        .delete(notifications)
        .where(and(eq(notifications.documentId, documentId), eq(notifications.kind, "review_requested"), isNull(notifications.readAt))),
    );
  });

// ---------- Writing ----------

/** Revision 1 of a document, as a draft, and the document pointing at it. */
export const insertFirstRevision = (db: Database, input: { documentId: string; actor: Actor; source: string; file: SpecFile }) =>
  Effect.gen(function* () {
    const revision = yield* insertRevision(db, { ...input, number: 1, state: "draft" });
    yield* query((db) => db.update(documents).set({ latestRevisionId: revision.id }).where(eq(documents.id, input.documentId)));
    return revision;
  });

/** Creates a document in Draft from a Markdown spec file. */
export const createDocument = (actor: Actor, markdown: string) =>
  transaction(
    Effect.gen(function* () {
      const { file, frontmatter } = yield* parse(markdown);
      const parent = frontmatter.parent ? yield* findParent(actor, frontmatter.parent) : null;
      const slug = yield* uniqueSlug(actor, frontmatter.title);
      const db = yield* Db;

      const [document] = yield* Effect.promise(() =>
        db
          .insert(documents)
          .values({
            workspaceId: actor.workspaceId,
            slug,
            title: frontmatter.title,
            summary: frontmatter.summary ?? "",
            type: frontmatter.type ?? "spec",
            template: frontmatter.template ?? "feature-spec",
            parentId: parent?.id ?? null,
            ownerId: actor.memberId,
          })
          .returning(),
      );
      yield* insertFirstRevision(db, { documentId: document!.id, actor, source: markdown, file });
      yield* record(actor, document!.id, "created");
      return { id: document!.id, slug, revision: 1 };
    }),
  );

/**
 * Saves a new revision. A draft is simply replaced as the latest revision. Once a document has
 * been approved, the new revision is a proposal and the approved one stays live until it passes review.
 */
export const submitRevision = (actor: Actor, idOrSlug: string, markdown: string) =>
  transaction(Effect.flatMap(findDocumentToMove(actor, idOrSlug), (document) => addRevision(actor, document, markdown)));

/** Saves a new revision of a document the caller has locked. See `submitRevision`. */
export const addRevision = (actor: Actor, document: DocumentRow, markdown: string) =>
    Effect.gen(function* () {
      if (document.status === "writing") {
        return yield* new WrongStatus({ status: document.status, reason: "An agent is still writing this document. Finish with finish_writing." });
      }
      const { file, frontmatter } = yield* parse(markdown);
      const parent = frontmatter.parent ? yield* findParent(actor, frontmatter.parent) : null;
      if (parent?.id === document.id) return yield* new InvalidSpecFile({ reason: "A document cannot be its own parent." });
      const db = yield* Db;

      const [{ last }] = (yield* Effect.promise(() =>
        db.select({ last: sql<number>`max(${revisions.number})` }).from(revisions).where(eq(revisions.documentId, document.id)),
      )) as [{ last: number }];
      const state = document.approvedRevisionId ? "proposed" : "draft";
      const revision = yield* insertRevision(db, { documentId: document.id, number: last + 1, actor, source: markdown, state, file });

      yield* query((db) =>
        db
          .update(documents)
          .set({
            latestRevisionId: revision.id,
            title: frontmatter.title,
            summary: frontmatter.summary ?? document.summary,
            parentId: frontmatter.parent === undefined ? document.parentId : (parent?.id ?? null),
            // A change during review restarts the review.
            status: document.status === "in_review" ? "in_progress" : document.status,
            updatedAt: new Date(),
          })
          .where(eq(documents.id, document.id)),
      );
      yield* record(actor, document.id, "revised", `Revision ${last + 1}`);
      return { id: document.id, slug: document.slug, revision: last + 1, state };
    });

/** Sets a document's reviewers to exactly these members. */
const replaceReviewers = (documentId: string, memberIds: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    yield* query((db) => db.delete(documentReviewers).where(eq(documentReviewers.documentId, documentId)));
    if (memberIds.length) yield* query((db) => db.insert(documentReviewers).values(memberIds.map((memberId) => ({ documentId, memberId }))));
  });

/** True when a revision has reviewers and every one of them has approved it. */
const everyoneApproved = (revisionId: string) =>
  query((db) => db.select({ decision: reviews.decision }).from(reviews).where(eq(reviews.revisionId, revisionId))).pipe(
    Effect.map((all) => all.length > 0 && all.every((r) => r.decision === "approved")),
  );

/**
 * Asks members to review the latest revision. With no reviewers named, it asks the person the actor
 * is (for an agent: the person it works for). Only the owner or an admin may ask. Agents may request
 * review; only people decide.
 */
export const requestReview = (actor: Actor, idOrSlug: string, named: ReadonlyArray<string>) =>
  transaction(
    Effect.gen(function* () {
      const document = yield* findDocumentToMove(actor, idOrSlug);
      if (!mayManage(actor, document)) {
        return yield* new NotAllowed({ reason: "Only the document's owner or an admin can ask for a review." });
      }
      if (document.status === "rejected") {
        return yield* new WrongStatus({ status: document.status, reason: "This document was rejected. A person has to reopen it first." });
      }
      if (document.status === "writing") {
        return yield* new WrongStatus({ status: document.status, reason: "This document is still being written. Call finish_writing first." });
      }
      if (document.status === "in_review") {
        return yield* new WrongStatus({ status: document.status, reason: "This document is already in review." });
      }
      if (document.status === "approved" && document.latestRevisionId === document.approvedRevisionId) {
        return yield* new WrongStatus({ status: document.status, reason: "Nothing to review: submit a new revision first." });
      }
      const revisionId = document.latestRevisionId!;
      const [latest] = yield* query((db) => db.select({ state: revisions.state }).from(revisions).where(eq(revisions.id, revisionId)));
      if (latest?.state === "rejected") {
        return yield* new WrongStatus({ status: document.status, reason: "This proposal was rejected. Submit a new revision first." });
      }
      // No one named: the document's reviewers, else the person asking (or the person an agent works for).
      const assigned = named.length > 0 ? [] : yield* query((db) => db.select({ id: documentReviewers.memberId }).from(documentReviewers).where(eq(documentReviewers.documentId, document.id)));
      const reviewers = named.length > 0 ? named : assigned.length > 0 ? assigned.map((a) => a.id) : [actor.memberId];

      const found = yield* query((db) =>
        db
          .select()
          .from(members)
          .where(
            and(
              eq(members.workspaceId, actor.workspaceId),
              isNull(members.removedAt),
              or(
                inArray(members.email, reviewers.map((r) => r.toLowerCase())),
                inArray(members.id, reviewers.filter((r) => UUID.test(r))),
              ),
            ),
          ),
      );
      const missing = reviewers.filter((r) => !found.some((m) => m.email === r.toLowerCase() || m.id === r.toLowerCase()));
      if (missing.length > 0) return yield* new NotFound({ what: "member", id: missing.join(", ") });

      // Named reviewers become the document's reviewers, for its next reviews too.
      if (named.length > 0) yield* replaceReviewers(document.id, found.map((m) => m.id));
      // The revision waits for exactly these people: anyone asked on it before and not now is not waited for.
      yield* query((db) => db.delete(reviews).where(and(eq(reviews.revisionId, revisionId), notInArray(reviews.reviewerId, found.map((m) => m.id)))));
      // Someone who already decided on this revision is asked again.
      yield* query((db) =>
        db
          .insert(reviews)
          .values(found.map((m) => ({ revisionId, reviewerId: m.id })))
          .onConflictDoUpdate({ target: [reviews.revisionId, reviews.reviewerId], set: { decision: "pending", reason: null, decidedAt: null } }),
      );
      yield* query((db) => db.update(revisions).set({ state: "proposed" }).where(eq(revisions.id, revisionId)));
      yield* query((db) => db.update(documents).set({ status: "in_review", updatedAt: new Date() }).where(eq(documents.id, document.id)));
      yield* record(actor, document.id, "review_requested", found.map((m) => m.name).join(", "));
      // Whoever the revision now waits for, as the dashboard's "waiting for your review" decides it.
      const waiting = yield* query((db) =>
        db
          .select({ reviewerId: reviews.reviewerId })
          .from(reviews)
          .where(and(eq(reviews.revisionId, revisionId), eq(reviews.decision, "pending"), inArray(reviews.reviewerId, found.map((m) => m.id)))),
      );
      yield* notify(actor, waiting.map((r) => r.reviewerId), { kind: "review_requested", documentId: document.id });
      return { id: document.id, status: "in_review" as const, reviewers: found.map((m) => m.name) };
    }),
  );

/**
 * A reviewer approves the revision under review or asks for changes. Only people decide, never agents.
 * Changes are asked for in comment threads: the reviewer's open threads on the revision, plus an
 * optional note that becomes a general thread on the whole document (and stays as the review's reason).
 * The note is required only when the reviewer has no open threads of their own on the revision.
 */
export const decide = (actor: Actor, idOrSlug: string, decision: Decision, reason?: string) =>
  transaction(
    Effect.gen(function* () {
      if (actor.viaAgent) return yield* new NotAllowed({ reason: "Agents cannot approve or request changes. A person has to decide." });
      const note = reason?.trim() || null;
      const document = yield* findDocumentToMove(actor, idOrSlug);
      const revisionId = document.latestRevisionId!;
      const [review] = yield* query((db) =>
        db
          .select()
          .from(reviews)
          .where(and(eq(reviews.revisionId, revisionId), eq(reviews.reviewerId, actor.memberId))),
      );
      if (!review) return yield* new NotAllowed({ reason: "You were not asked to review this revision." });
      if (review.decision !== "pending") return yield* new AlreadyDecided({ decision: review.decision });
      if (document.status !== "in_review") {
        return yield* new WrongStatus({ status: document.status, reason: "This document is not in review." });
      }
      if (decision === "changes_requested" && !note) {
        const mine = yield* query((db) =>
          db
            .select({ id: commentThreads.id })
            .from(commentThreads)
            // Started by the reviewer themselves, not by an agent acting for them.
            .innerJoin(comments, and(eq(comments.threadId, commentThreads.id), eq(comments.authorId, actor.memberId), eq(comments.viaAgent, false)))
            .where(and(or(isNull(commentThreads.part), inArray(commentThreads.part, ["design", "implementation"])), eq(commentThreads.revisionId, revisionId), eq(commentThreads.authorId, actor.memberId), isNull(commentThreads.resolvedAt)))
            .limit(1),
        );
        if (mine.length === 0) return yield* new InvalidInput({ reason: "Say what needs to change: comment on the spec, or add a note." });
      }

      yield* query((db) =>
        db
          .update(reviews)
          .set({ decision, reason: note, decidedAt: new Date() })
          .where(eq(reviews.id, review.id)),
      );

      let status: DocumentRow["status"] = "in_review";
      let threadId: string | null = null;
      if (decision === "changes_requested") {
        status = "in_progress";
        yield* query((db) => db.update(revisions).set({ state: "changes_requested" }).where(eq(revisions.id, revisionId)));
        if (note) {
          const [thread] = yield* query((db) =>
            db
              .insert(commentThreads)
              .values({ documentId: document.id, revisionId, part: null, sectionKey: null, reviewId: review.id, authorId: actor.memberId })
              .returning({ id: commentThreads.id }),
          );
          threadId = thread!.id;
          yield* query((db) => db.insert(comments).values({ threadId: thread!.id, authorId: actor.memberId, viaAgent: false, clientName: null, body: note }));
        }
      } else if (yield* everyoneApproved(revisionId)) {
        status = "approved";
        yield* query((db) => db.update(revisions).set({ state: "approved" }).where(eq(revisions.id, revisionId)));
      }
      yield* query((db) =>
        db
          .update(documents)
          .set({ status, updatedAt: new Date(), ...(status === "approved" ? { approvedRevisionId: revisionId } : {}) })
          .where(eq(documents.id, document.id)),
      );
      yield* record(actor, document.id, decision, note);
      yield* notify(actor, [document.ownerId], { kind: decision, documentId: document.id, threadId });
      return { id: document.id, status, threadId };
    }),
  );

/** Takes a document out of review, back to In progress. The owner or an admin; people only. */
export const withdrawReview = (actor: Actor, idOrSlug: string) =>
  transaction(
    Effect.gen(function* () {
      const document = yield* findDocumentToMove(actor, idOrSlug);
      yield* managerOnly(actor, document, "withdraw a review");
      if (document.status !== "in_review") {
        return yield* new WrongStatus({ status: document.status, reason: "This document is not in review." });
      }
      const revisionId = document.latestRevisionId!;
      yield* moveStatus(document, "in_progress");
      yield* endReview(document.id, revisionId);
      // As submitRevision leaves it: a proposal while an approved revision is live, else a draft.
      yield* query((db) =>
        db.update(revisions).set({ state: document.approvedRevisionId ? "proposed" : "draft" }).where(eq(revisions.id, revisionId)),
      );
      yield* record(actor, document.id, "review_withdrawn");
      return { id: document.id, status: "in_progress" as const };
    }),
  );

/** How long a reject reason may be; the same as a comment, which it becomes. */
const MAX_REASON = 10_000;

/**
 * Says this will not be done. The latest revision becomes rejected and any review of it ends. A
 * document with an approved revision stays approved: only the proposal is rejected. The optional
 * reason becomes a general thread on the document. The owner or an admin; people only.
 */
export const rejectDocument = (actor: Actor, idOrSlug: string, reason?: string) =>
  transaction(
    Effect.gen(function* () {
      const note = reason?.trim() || null;
      if (note && note.length > MAX_REASON) return yield* new InvalidInput({ reason: `A reason can be at most ${MAX_REASON} characters.` });
      const document = yield* findDocumentToMove(actor, idOrSlug);
      yield* managerOnly(actor, document, "reject a document");
      if (document.status === "rejected") {
        return yield* new WrongStatus({ status: document.status, reason: "This document is already rejected." });
      }
      if (document.status === "approved") {
        return yield* new WrongStatus({ status: document.status, reason: "This document is approved. Ask for a review of a new revision to change it." });
      }
      if (document.status === "writing") {
        return yield* new WrongStatus({ status: document.status, reason: "This document is still being written. Discard the writing instead." });
      }
      const revisionId = document.latestRevisionId!;
      const status = document.approvedRevisionId ? ("approved" as const) : ("rejected" as const);
      yield* moveStatus(document, status);
      yield* endReview(document.id, revisionId);
      yield* query((db) => db.update(revisions).set({ state: "rejected" }).where(eq(revisions.id, revisionId)));

      let threadId: string | null = null;
      if (note) {
        const [thread] = yield* query((db) =>
          db
            .insert(commentThreads)
            .values({ documentId: document.id, revisionId, part: null, sectionKey: null, authorId: actor.memberId })
            .returning({ id: commentThreads.id }),
        );
        threadId = thread!.id;
        yield* query((db) => db.insert(comments).values({ threadId: thread!.id, authorId: actor.memberId, viaAgent: false, clientName: null, body: note }));
      }
      yield* record(actor, document.id, "rejected", note);
      yield* notify(actor, [document.ownerId], { kind: "rejected", documentId: document.id, threadId });
      return { id: document.id, status, threadId };
    }),
  );

/** Takes a rejected document up again, back to In progress. The owner or an admin; people only. */
export const reopenDocument = (actor: Actor, idOrSlug: string) =>
  transaction(
    Effect.gen(function* () {
      const document = yield* findDocumentToMove(actor, idOrSlug);
      yield* managerOnly(actor, document, "reopen a document");
      if (document.status !== "rejected") {
        return yield* new WrongStatus({ status: document.status, reason: "This document is not rejected." });
      }
      yield* moveStatus(document, "in_progress");
      yield* query((db) => db.update(revisions).set({ state: "draft" }).where(eq(revisions.id, document.latestRevisionId!)));
      yield* record(actor, document.id, "reopened");
      yield* notify(actor, [document.ownerId], { kind: "reopened", documentId: document.id });
      return { id: document.id, status: "in_progress" as const };
    }),
  );

// ---------- Reading ----------

/** Every document of the actor's workspace as a list row, with its path, last change and whether it waits for the actor's review. */
export const listDocuments = (actor: Actor) =>
  Effect.gen(function* () {
    const db = yield* Db;
    // One connection runs one query at a time, so these run in sequence.
    const { docs, people, lastEvents, progress, pending, open, assigned, asked, writing } = yield* Effect.promise(async () => {
      const docs = await db.select().from(documents).where(inWorkspace(actor));
      const people = await db.select({ id: members.id, name: members.name }).from(members).where(eq(members.workspaceId, actor.workspaceId));
      const lastEvents = await db
        .selectDistinctOn([events.documentId], { documentId: events.documentId, at: events.createdAt, viaAgent: events.viaAgent })
        .from(events)
        .innerJoin(documents, eq(documents.id, events.documentId))
        .where(inWorkspace(actor))
        .orderBy(events.documentId, desc(events.createdAt));
      const progress = await db
        .selectDistinctOn([events.documentId], { documentId: events.documentId, detail: events.detail })
        .from(events)
        .innerJoin(documents, eq(documents.id, events.documentId))
        .where(and(inWorkspace(actor), eq(events.kind, "progress"), sql`${events.createdAt} > now() - make_interval(mins => ${ACTIVITY_MINUTES})`))
        .orderBy(events.documentId, desc(events.createdAt));
      // The actor's member row is in their workspace, so their reviews are too.
      const pending = await db
        .select({ revisionId: reviews.revisionId })
        .from(reviews)
        .where(and(eq(reviews.reviewerId, actor.memberId), eq(reviews.decision, "pending")));
      const open = await db
        .select({ documentId: commentThreads.documentId, count: sql<number>`count(*)::int` })
        .from(commentThreads)
        .innerJoin(documents, eq(documents.id, commentThreads.documentId))
        .where(and(inWorkspace(actor), isNull(commentThreads.resolvedAt), or(isNull(commentThreads.part), inArray(commentThreads.part, ["design", "implementation"]))))
        .groupBy(commentThreads.documentId);
      const assigned = await db
        .select({ documentId: documentReviewers.documentId, memberId: documentReviewers.memberId })
        .from(documentReviewers)
        .innerJoin(documents, eq(documents.id, documentReviewers.documentId))
        .where(inWorkspace(actor));
      const asked = await db
        .select({ documentId: documents.id, memberId: reviews.reviewerId, decision: reviews.decision })
        .from(reviews)
        .innerJoin(documents, eq(documents.latestRevisionId, reviews.revisionId))
        .where(inWorkspace(actor));
      const writing = await db
        .select({
          documentId: writingSessions.documentId,
          note: writingSessions.note,
          idleMinutes: sql<number>`floor(extract(epoch from now() - ${writingSessions.activeAt}) / 60)::int`,
        })
        .from(writingSessions)
        .innerJoin(documents, eq(documents.id, writingSessions.documentId))
        .where(inWorkspace(actor));
      return { docs, people, lastEvents, progress, pending, open, assigned, asked, writing };
    });
    const byId = new Map(docs.map((d) => [d.id, d]));
    const names = new Map(people.map((p) => [p.id, p.name]));
    const changed = new Map(lastEvents.map((e) => [e.documentId, e]));
    const activity = new Map(progress.map((e) => [e.documentId, e.detail]));
    const waiting = new Set(pending.map((p) => p.revisionId));
    const sessions = new Map(writing.map((w) => [w.documentId, w]));
    const writingOf = (doc: DocumentRow): DocumentSummary["writing"] => {
      const session = sessions.get(doc.id);
      if (!session) return null;
      return {
        note: session.note,
        stalled: session.idleMinutes >= STALLED_MINUTES,
        idleMinutes: session.idleMinutes,
      };
    };
    const openThreads = new Map(open.map((o) => [o.documentId, o.count]));
    // Each document's reviewers: assigned ones, and anyone asked on its latest revision, with their decision there.
    const reviewersOf = new Map<string, Map<string, DocumentSummary["reviewers"][number]["decision"]>>();
    const reviewer = (documentId: string) => reviewersOf.get(documentId) ?? reviewersOf.set(documentId, new Map()).get(documentId)!;
    for (const a of assigned) if (!reviewer(a.documentId).has(a.memberId)) reviewer(a.documentId).set(a.memberId, null);
    for (const a of asked) reviewer(a.documentId).set(a.memberId, a.decision);

    const path = (doc: DocumentRow): string[] => {
      const titles: string[] = [];
      let parent = doc.parentId ? byId.get(doc.parentId) : undefined;
      while (parent && titles.length < 20) {
        titles.unshift(parent.title);
        parent = parent.parentId ? byId.get(parent.parentId) : undefined;
      }
      return titles;
    };

    return docs
      .map(
        (doc): DocumentSummary => ({
          id: doc.id,
          slug: doc.slug,
          type: doc.type,
          title: doc.title,
          summary: doc.summary,
          status: doc.status,
          owner: { id: doc.ownerId, name: names.get(doc.ownerId) ?? "Unknown" },
          parentId: doc.parentId,
          path: path(doc),
          changedAt: (changed.get(doc.id)?.at ?? doc.updatedAt).toISOString(),
          changedViaAgent: changed.get(doc.id)?.viaAgent ?? false,
          activity: activity.get(doc.id) ?? null,
          writing: writingOf(doc),
          waitingForMe: doc.status === "in_review" && !!doc.latestRevisionId && waiting.has(doc.latestRevisionId),
          openThreads: openThreads.get(doc.id) ?? 0,
          tags: doc.tags,
          dueDate: doc.dueDate,
          priority: doc.priority,
          assignee: doc.assigneeId ? { id: doc.assigneeId, name: names.get(doc.assigneeId) ?? "Unknown" } : null,
          reviewers: [...(reviewersOf.get(doc.id) ?? new Map())]
            .map(([id, decision]) => ({ id, name: names.get(id) ?? "Unknown", decision }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        }),
      )
      .sort((a, b) => b.changedAt.localeCompare(a.changedAt));
  });

const summaryOf = (actor: Actor, id: string) =>
  Effect.map(listDocuments(actor), (all) => all.find((d) => d.id === id)!);

export const MAX_TAGS = 10;
const MAX_TAG = 32;

/** Trimmed, at most MAX_TAG characters each, without repeats (in any case), in the order given. */
export const cleanTags = (tags: ReadonlyArray<string>): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim().replace(/\s+/g, " ").slice(0, MAX_TAG);
    if (tag && !seen.has(tag.toLowerCase())) {
      seen.add(tag.toLowerCase());
      out.push(tag);
    }
  }
  return out;
};

/**
 * Sets a document's tags, due date, priority and assignee; only those given change, and null clears a
 * due date, a priority or the assignee. Anyone in the workspace may, but not agents: these are people's triage.
 */
export const updateFields = (
  actor: Actor,
  idOrSlug: string,
  input: { tags?: ReadonlyArray<string>; dueDate?: string | null; priority?: Priority | null; assigneeId?: string | null },
) =>
  Effect.gen(function* () {
    if (actor.viaAgent) return yield* new NotAllowed({ reason: "Tags, due dates and priorities are set by people." });
    const document = yield* findDocument(actor, idOrSlug);
    const change: Partial<Pick<DocumentRow, "tags" | "dueDate" | "priority" | "assigneeId">> = {};
    if (input.tags !== undefined) {
      const tags = cleanTags(input.tags);
      if (tags.length > MAX_TAGS) return yield* new InvalidInput({ reason: `A document can have at most ${MAX_TAGS} tags.` });
      change.tags = tags;
    }
    if (input.dueDate !== undefined) {
      if (input.dueDate !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) || Number.isNaN(Date.parse(`${input.dueDate}T00:00:00Z`)))) {
        return yield* new InvalidInput({ reason: "Give the due date as YYYY-MM-DD." });
      }
      change.dueDate = input.dueDate;
    }
    if (input.priority !== undefined) change.priority = input.priority;
    if (input.assigneeId !== undefined) {
      const id = input.assigneeId;
      if (id !== null) {
        const found = UUID.test(id)
          ? yield* query((db) =>
              db
                .select({ id: members.id })
                .from(members)
                .where(and(eq(members.id, id), eq(members.workspaceId, actor.workspaceId), isNull(members.removedAt))),
            )
          : [];
        if (!found.length) return yield* new NotFound({ what: "member", id });
      }
      change.assigneeId = id;
    }
    if (Object.keys(change).length) yield* query((db) => db.update(documents).set(change).where(eq(documents.id, document.id)));
    return yield* summaryOf(actor, document.id);
  });

/**
 * Sets who a document goes to for review: the owner or an admin, people only. While it is in review,
 * someone added is asked on the revision and told, and someone removed is no longer waited for; once
 * everyone left has approved, the revision is approved. A review always keeps at least one reviewer.
 */
export const setReviewers = (actor: Actor, idOrSlug: string, memberIds: ReadonlyArray<string>) =>
  transaction(
    Effect.gen(function* () {
      if (actor.viaAgent) return yield* new NotAllowed({ reason: "People choose who reviews a document." });
      const document = yield* findDocumentToMove(actor, idOrSlug);
      if (!mayManage(actor, document)) return yield* new NotAllowed({ reason: "Only the document's owner or an admin can choose its reviewers." });
      const ids = [...new Set(memberIds)];
      const found = ids.length
        ? yield* query((db) =>
            db
              .select({ id: members.id })
              .from(members)
              .where(and(eq(members.workspaceId, actor.workspaceId), isNull(members.removedAt), inArray(members.id, ids.filter((id) => UUID.test(id))))),
          )
        : [];
      const missing = ids.filter((id) => !found.some((m) => m.id === id));
      if (missing.length) return yield* new NotFound({ what: "member", id: missing.join(", ") });

      if (document.status === "in_review") {
        if (!ids.length) return yield* new InvalidInput({ reason: "A spec in review needs at least one reviewer. Withdraw it from review instead." });
        const revisionId = document.latestRevisionId!;
        const before = yield* query((db) => db.select({ memberId: reviews.reviewerId }).from(reviews).where(eq(reviews.revisionId, revisionId)));
        const added = ids.filter((id) => !before.some((b) => b.memberId === id));
        yield* query((db) => db.delete(reviews).where(and(eq(reviews.revisionId, revisionId), notInArray(reviews.reviewerId, ids))));
        if (added.length) {
          yield* query((db) => db.insert(reviews).values(added.map((reviewerId) => ({ revisionId, reviewerId }))));
          yield* notify(actor, added, { kind: "review_requested", documentId: document.id });
        }
        // Removing the last person still to decide can leave everyone else's approval.
        if (yield* everyoneApproved(revisionId)) {
          yield* query((db) => db.update(revisions).set({ state: "approved" }).where(eq(revisions.id, revisionId)));
          yield* query((db) => db.update(documents).set({ status: "approved", approvedRevisionId: revisionId, updatedAt: new Date() }).where(eq(documents.id, document.id)));
        }
      }
      yield* replaceReviewers(document.id, ids);
      const names = ids.length ? yield* query((db) => db.select({ name: members.name }).from(members).where(inArray(members.id, ids))) : [];
      yield* record(actor, document.id, "reviewers_changed", names.map((m) => m.name).join(", ") || null);
      return yield* summaryOf(actor, document.id);
    }),
  );

export interface GetDocumentOptions {
  /** "approved" (the default, falling back to the latest when nothing is approved), "latest", or a number. */
  revision?: "approved" | "latest" | number;
  part?: Part;
  section?: string;
}

/** One document of the actor's workspace at one revision, with its sections, reviews and revision history. */
export const getDocument = (actor: Actor, idOrSlug: string, options: GetDocumentOptions = {}) =>
  Effect.gen(function* () {
    const document = yield* findDocument(actor, idOrSlug);
    const db = yield* Db;
    const history = yield* Effect.promise(() =>
      db
        .select({ revision: revisions, author: { id: members.id, name: members.name } })
        .from(revisions)
        .innerJoin(members, eq(members.id, revisions.authorId))
        .where(eq(revisions.documentId, document.id))
        .orderBy(desc(revisions.number)),
    );
    const want = options.revision ?? "approved";
    const chosen =
      typeof want === "number"
        ? history.find((h) => h.revision.number === want)
        : want === "latest"
          ? history[0]
          : (history.find((h) => h.revision.id === document.approvedRevisionId) ?? history[0]);
    if (!chosen) return yield* new NotFound({ what: "revision", id: `${document.slug}@${String(want)}` });

    const filters = [eq(sections.revisionId, chosen.revision.id), inArray(sections.part, ["design", "implementation"])];
    if (options.part) filters.push(eq(sections.part, options.part));
    if (options.section) filters.push(eq(sections.key, options.section));
    const [rows, reviewRows, summary] = yield* Effect.all([
      query((db) =>
        db
          .select({ part: sections.part, key: sections.key, title: sections.title, position: sections.position, markdown: sections.markdown })
          .from(sections)
          .where(and(...filters))
          .orderBy(sql`case ${sections.part} when 'design' then 0 when 'implementation' then 1 else 2 end`, sections.position),
      ),
      query((db) =>
        db
          .select({ review: reviews, reviewer: { id: members.id, name: members.name } })
          .from(reviews)
          .innerJoin(members, eq(members.id, reviews.reviewerId))
          .where(eq(reviews.revisionId, chosen.revision.id)),
      ),
      summaryOf(actor, document.id),
    ]);
    if (options.section && rows.length === 0) {
      return yield* new NotFound({ what: "section", id: `${document.slug}#${options.section}` });
    }

    const info = (h: (typeof history)[number]): RevisionInfo => ({
      id: h.revision.id,
      number: h.revision.number,
      state: h.revision.state,
      author: h.author,
      viaAgent: h.revision.viaAgent,
      clientName: h.revision.clientName,
      createdAt: h.revision.createdAt.toISOString(),
    });
    const view: DocumentView = {
      document: summary,
      revision: info(chosen),
      approvedRevisionNumber: history.find((h) => h.revision.id === document.approvedRevisionId)?.revision.number ?? null,
      sections: rows,
      reviews: reviewRows.map((r) => ({
        reviewer: r.reviewer,
        decision: r.review.decision,
        reason: r.review.reason,
        decidedAt: r.review.decidedAt?.toISOString() ?? null,
      })),
      revisions: history.map(info),
      moves: movesFor(actor, document, history[0]?.revision.state ?? null),
      source: reviewedSource(chosen.revision.source),
    };
    return view;
  });

/** The actor's workspace's tree, parents before children, optionally only below one document. */
export const getTree = (actor: Actor, rootIdOrSlug?: string) =>
  Effect.gen(function* () {
    const root = rootIdOrSlug ? yield* findDocument(actor, rootIdOrSlug) : null;
    const all = yield* query((db) =>
      db
        .select({ id: documents.id, slug: documents.slug, title: documents.title, type: documents.type, status: documents.status, parentId: documents.parentId })
        .from(documents)
        .where(inWorkspace(actor))
        .orderBy(documents.title),
    );
    const children = new Map<string | null, typeof all>();
    for (const doc of all) children.set(doc.parentId, [...(children.get(doc.parentId) ?? []), doc]);

    const out: TreeNode[] = [];
    const walk = (parentId: string | null, depth: number) => {
      for (const doc of children.get(parentId) ?? []) {
        out.push({ ...doc, depth });
        walk(doc.id, depth + 1);
      }
    };
    if (root) {
      out.push({ ...all.find((d) => d.id === root.id)!, depth: 0 });
      walk(root.id, 1);
    } else {
      walk(null, 0);
    }
    return out;
  });

/** Full-text search over the latest revision's sections of the actor's workspace's documents. */
export const searchDocuments = (actor: Actor, text: string, filters: { type?: DocumentSummary["type"]; status?: DocumentSummary["status"] } = {}) =>
  Effect.gen(function* () {
    if (!text.trim()) return [] as SearchHit[];
    const q = sql`websearch_to_tsquery('english', ${text})`;
    const rows = yield* query((db) =>
      db
        .select({
          documentId: documents.id,
          part: sections.part,
          key: sections.key,
          title: sections.title,
          snippet: sql<string>`ts_headline('english', ${sections.markdown}, ${q}, 'MaxWords=24, MinWords=8, StartSel=«, StopSel=»')`,
          rank: sql<number>`ts_rank(${sections.search}, ${q})`,
        })
        .from(sections)
        .innerJoin(documents, eq(documents.latestRevisionId, sections.revisionId))
        .where(
          and(
            inWorkspace(actor),
            inArray(sections.part, ["design", "implementation"]),
            sql`${sections.search} @@ ${q}`,
            filters.type ? eq(documents.type, filters.type) : undefined,
            filters.status ? eq(documents.status, filters.status) : undefined,
          ),
        )
        .orderBy(sql`ts_rank(${sections.search}, ${q}) desc`)
        .limit(50),
    );
    const summaries = new Map((yield* listDocuments(actor)).map((d) => [d.id, d]));
    const seen = new Set<string>();
    const hits: SearchHit[] = [];
    for (const row of rows) {
      if (seen.has(row.documentId)) continue;
      seen.add(row.documentId);
      hits.push({ document: summaries.get(row.documentId)!, section: { part: row.part, key: row.key, title: row.title }, snippet: row.snippet });
    }
    return hits;
  });
