import {
  type Actor,
  type Comment,
  type CommentThread,
  type Part,
  type Quote,
  type Reaction,
  type ReactionEmoji,
  InvalidInput,
  mentionedIds,
  mentionToken,
  NotAllowed,
  NotFound,
  REACTIONS,
} from "@specline/contract";
import { findQuote } from "@specline/markdown";
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { query, schema, transaction } from "./db/index.ts";
import { findDocument } from "./documents.ts";
import { notify } from "./notifications.ts";

const { commentThreads, comments, commentReactions, documents, members, revisions, sections } = schema;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY = 10_000;

type DocumentRow = Effect.Success<ReturnType<typeof findDocument>>;
type ThreadRow = typeof commentThreads.$inferSelect;
type CommentRow = typeof comments.$inferSelect;

/** Which revision to read: as for getDocument, "approved" falls back to the latest when nothing is approved. */
export type RevisionChoice = "approved" | "latest" | number;

// ---------- Lookups ----------

const findRevision = (document: DocumentRow, want: RevisionChoice) =>
  Effect.gen(function* () {
    const rows = yield* query((db) =>
      db
        .select({ id: revisions.id, number: revisions.number })
        .from(revisions)
        .where(
          typeof want === "number"
            ? and(eq(revisions.documentId, document.id), eq(revisions.number, want))
            : eq(revisions.id, (want === "approved" ? document.approvedRevisionId : null) ?? document.latestRevisionId!),
        ),
    );
    return rows[0] ?? (yield* new NotFound({ what: "revision", id: `${document.slug}@${String(want)}` }));
  });

/** A thread on a document of the actor's workspace. One elsewhere is not found. */
const findThread = (actor: Actor, id: string) =>
  Effect.gen(function* () {
    const rows = UUID.test(id)
      ? yield* query((db) =>
          db
            .select({ thread: commentThreads })
            .from(commentThreads)
            .innerJoin(documents, eq(documents.id, commentThreads.documentId))
            .where(and(eq(commentThreads.id, id), eq(documents.workspaceId, actor.workspaceId))),
        )
      : [];
    return rows[0]?.thread ?? (yield* new NotFound({ what: "comment thread", id }));
  });

/** A comment in a thread on a document of the actor's workspace. One elsewhere, or deleted, is not found. */
const findComment = (actor: Actor, id: string) =>
  Effect.gen(function* () {
    const rows = UUID.test(id)
      ? yield* query((db) =>
          db
            .select({ comment: comments })
            .from(comments)
            .innerJoin(commentThreads, eq(commentThreads.id, comments.threadId))
            .innerJoin(documents, eq(documents.id, commentThreads.documentId))
            .where(and(eq(comments.id, id), eq(documents.workspaceId, actor.workspaceId))),
        )
      : [];
    const row = rows[0]?.comment;
    return row && !row.deletedAt ? row : yield* new NotFound({ what: "comment", id });
  });

const checkBody = (body: string) =>
  Effect.gen(function* () {
    const text = body.trim();
    if (!text) return yield* new InvalidInput({ reason: "Write something in the comment." });
    if (text.length > MAX_BODY) return yield* new InvalidInput({ reason: `A comment can be at most ${MAX_BODY} characters.` });
    return text;
  });

/** The members a body mentions. Each has to be someone active in the actor's workspace: a wrong id is a mistake in the comment. */
const mentioned = (actor: Actor, body: string) =>
  Effect.gen(function* () {
    const ids = mentionedIds(body);
    if (ids.length === 0) return ids;
    const found = yield* query((db) =>
      db
        .select({ id: members.id })
        .from(members)
        .where(and(inArray(members.id, ids), eq(members.workspaceId, actor.workspaceId), isNull(members.removedAt))),
    );
    const missing = ids.filter((id) => !found.some((m) => m.id === id));
    if (missing.length > 0) {
      return yield* new InvalidInput({
        reason: `${missing.map(mentionToken).join(", ")} ${missing.length === 1 ? "is" : "are"} not in this workspace. Mention people as <@id>, with the id list_members shows.`,
      });
    }
    return ids;
  });

const notAgent = (actor: Actor, what: string) =>
  actor.viaAgent ? Effect.fail(new NotAllowed({ reason: `Agents cannot ${what}. A person has to do that.` })) : Effect.void;

/** The thread's author, the document's owner or an admin may resolve. Agents never. */
const mayResolve = (actor: Actor, thread: ThreadRow, document: DocumentRow) =>
  !actor.viaAgent && (thread.authorId === actor.memberId || document.ownerId === actor.memberId || actor.role === "admin");

// ---------- Building the views ----------

/** Every member of the actor's workspace by id, removed ones too. */
const names = (actor: Actor) =>
  query((db) => db.select({ id: members.id, name: members.name }).from(members).where(eq(members.workspaceId, actor.workspaceId))).pipe(
    Effect.map((rows) => new Map(rows.map((r) => [r.id, r.name]))),
  );

const reactionsFor = (actor: Actor, commentIds: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    if (commentIds.length === 0) return new Map<string, Reaction[]>();
    const rows = yield* query((db) =>
      db
        .select({ commentId: commentReactions.commentId, emoji: commentReactions.emoji, id: members.id, name: members.name })
        .from(commentReactions)
        .innerJoin(members, eq(members.id, commentReactions.memberId))
        .where(inArray(commentReactions.commentId, [...commentIds]))
        .orderBy(asc(commentReactions.createdAt), asc(commentReactions.id)),
    );
    const out = new Map<string, Array<{ emoji: ReactionEmoji; people: Array<{ id: string; name: string }>; mine: boolean }>>();
    for (const row of rows) {
      const list = out.get(row.commentId) ?? [];
      let reaction = list.find((r) => r.emoji === row.emoji);
      if (!reaction) list.push((reaction = { emoji: row.emoji as ReactionEmoji, people: [], mine: false }));
      reaction.people.push({ id: row.id, name: row.name });
      reaction.mine ||= row.id === actor.memberId;
      out.set(row.commentId, list);
    }
    // Emojis in the contract's order, so the UI does not jump around.
    for (const list of out.values()) list.sort((a, b) => REACTIONS.indexOf(a.emoji) - REACTIONS.indexOf(b.emoji));
    return out as Map<string, Reaction[]>;
  });

const commentView = (actor: Actor, row: CommentRow, people: Map<string, string>, reactions: Reaction[]): Comment => ({
  id: row.id,
  author: { id: row.authorId, name: people.get(row.authorId) ?? "Unknown" },
  viaAgent: row.viaAgent,
  clientName: row.clientName,
  body: row.deletedAt ? "" : row.body,
  // `people` holds every member, removed ones too, so a mention of someone who has since left keeps its name.
  mentions: row.deletedAt ? [] : mentionedIds(row.body).flatMap((id) => (people.has(id) ? [{ id, name: people.get(id)! }] : [])),
  deleted: row.deletedAt !== null,
  mine: row.authorId === actor.memberId,
  createdAt: row.createdAt.toISOString(),
  reactions: row.deletedAt ? [] : reactions,
});

/** Threads with their comments, the outdated flag computed against one revision's sections. */
const threadViews = (actor: Actor, document: DocumentRow, revisionId: string, threads: ReadonlyArray<ThreadRow>) =>
  Effect.gen(function* () {
    if (threads.length === 0) return [] as CommentThread[];
    const threadIds = threads.map((t) => t.id);
    const [sectionRows, commentRows, numbers, people] = yield* Effect.all([
      query((db) =>
        db.select({ part: sections.part, key: sections.key, title: sections.title, markdown: sections.markdown }).from(sections).where(eq(sections.revisionId, revisionId)),
      ),
      query((db) => db.select().from(comments).where(inArray(comments.threadId, threadIds)).orderBy(asc(comments.createdAt), asc(comments.id))),
      query((db) => db.select({ id: revisions.id, number: revisions.number }).from(revisions).where(eq(revisions.documentId, document.id))),
      names(actor),
    ]);
    const reactions = yield* reactionsFor(actor, commentRows.map((c) => c.id));
    const revisionNumber = new Map(numbers.map((r) => [r.id, r.number]));

    return threads.map((thread): CommentThread => {
      const general = thread.part === null;
      const section = general ? undefined : sectionRows.find((s) => s.part === thread.part && s.key === thread.sectionKey);
      const outdated = !general && (!section || (thread.quote !== null && findQuote(section.markdown, thread.quote) === null));
      return {
        id: thread.id,
        documentId: thread.documentId,
        revisionNumber: revisionNumber.get(thread.revisionId) ?? 0,
        part: thread.part,
        section: thread.sectionKey,
        sectionTitle: section?.title ?? null,
        quote: thread.quote === null ? null : { text: thread.quote, prefix: thread.quotePrefix ?? "", suffix: thread.quoteSuffix ?? "" },
        outdated,
        review: thread.reviewId ? { reviewer: { id: thread.authorId, name: people.get(thread.authorId) ?? "Unknown" } } : null,
        resolved:
          thread.resolvedAt && thread.resolvedBy
            ? { by: { id: thread.resolvedBy, name: people.get(thread.resolvedBy) ?? "Unknown" }, at: thread.resolvedAt.toISOString() }
            : null,
        canResolve: mayResolve(actor, thread, document),
        createdAt: thread.createdAt.toISOString(),
        comments: commentRows.filter((c) => c.threadId === thread.id).map((c) => commentView(actor, c, people, reactions.get(c.id) ?? [])),
      };
    });
  });

// ---------- Reading ----------

export interface ListThreadsOptions {
  /** The revision the outdated flag is computed against. Defaults to "approved", like getDocument. */
  revision?: RevisionChoice;
  /** "all" (the default) or only threads not yet resolved. */
  status?: "open" | "all";
}

/** Every thread on a document, oldest first, with whether its anchor still holds in the revision read. */
export const listThreads = (actor: Actor, idOrSlug: string, options: ListThreadsOptions = {}) =>
  Effect.gen(function* () {
    const document = yield* findDocument(actor, idOrSlug);
    const revision = yield* findRevision(document, options.revision ?? "approved");
    const threads = yield* query((db) =>
      db
        .select()
        .from(commentThreads)
        .where(and(eq(commentThreads.documentId, document.id), or(isNull(commentThreads.part), inArray(commentThreads.part, ["design", "implementation"])), options.status === "open" ? isNull(commentThreads.resolvedAt) : undefined))
        .orderBy(asc(commentThreads.createdAt), asc(commentThreads.id)),
    );
    return yield* threadViews(actor, document, revision.id, threads);
  });

// ---------- Writing ----------

export interface StartThreadInput {
  /** The revision number being read; defaults to the latest. */
  revision?: number;
  /** Null for a general thread, on the whole document: then no section or quote. */
  part: Part | null;
  /** The section's key within the part. */
  section?: string;
  quote?: Quote;
  body: string;
}

/**
 * Starts a thread on a section, optionally on quoted text in it. An agent's quote must occur in the
 * section; its context is then taken from the section. A person's selection is stored as the UI sent it.
 * People mentioned in the body are told of the mention instead of the new thread.
 */
export const startThread = (actor: Actor, idOrSlug: string, input: StartThreadInput) =>
  transaction(
    Effect.gen(function* () {
      const body = yield* checkBody(input.body);
      const mentions = yield* mentioned(actor, body);
      const document = yield* findDocument(actor, idOrSlug);
      const revision = yield* findRevision(document, input.revision ?? "latest");
      if (input.part === null) {
        if (input.quote || input.section) return yield* new InvalidInput({ reason: "A general thread is on the whole document: leave out the section and the quote." });
        return yield* insertThread(actor, document, revision.id, { part: null, sectionKey: null, quote: null }, body, mentions);
      }
      const part = input.part;
      const inPart = yield* query((db) =>
        db
          .select({ key: sections.key, title: sections.title, markdown: sections.markdown })
          .from(sections)
          .where(and(eq(sections.revisionId, revision.id), eq(sections.part, part)))
          .orderBy(asc(sections.position)),
      );
      const section = inPart.find((s) => s.key === input.section);
      if (!section) {
        return yield* new InvalidInput({
          reason: inPart.length
            ? `There is no section "${input.section}" in the ${part} part of revision ${revision.number}. Its sections are: ${inPart.map((s) => s.key).join(", ")}.`
            : `Revision ${revision.number} has no ${part} part.`,
        });
      }

      let quote: Quote | null = null;
      if (input.quote) {
        const text = input.quote.text.trim();
        if (!text) return yield* new InvalidInput({ reason: "The quote is empty. Leave it out to comment on the whole section." });
        const found = findQuote(section.markdown, text);
        if (actor.viaAgent) {
          if (!found) {
            return yield* new InvalidInput({
              reason: `The quote "${text.slice(0, 80)}" does not occur in the "${section.title}" section (${part}, revision ${revision.number}). Quote the exact words from that section (get_document with part and section shows it), or leave quote out to comment on the whole section.`,
            });
          }
          quote = found;
        } else {
          quote = { text, prefix: input.quote.prefix, suffix: input.quote.suffix };
        }
      }

      return yield* insertThread(actor, document, revision.id, { part, sectionKey: section.key, quote }, body, mentions);
    }),
  );

/** Inserts a thread with its first comment and tells the people concerned; for `startThread`. */
const insertThread = (actor: Actor, document: DocumentRow, revisionId: string, at: { part: Part | null; sectionKey: string | null; quote: Quote | null }, body: string, mentions: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const [thread] = yield* query((db) =>
      db
        .insert(commentThreads)
        .values({
          documentId: document.id,
          revisionId,
          part: at.part,
          sectionKey: at.sectionKey,
          quote: at.quote?.text ?? null,
          quotePrefix: at.quote?.prefix ?? null,
          quoteSuffix: at.quote?.suffix ?? null,
          authorId: actor.memberId,
        })
        .returning(),
    );
    const [first] = yield* query((db) =>
      db
        .insert(comments)
        .values({ threadId: thread!.id, authorId: actor.memberId, viaAgent: actor.viaAgent, clientName: actor.clientName, body })
        .returning({ id: comments.id }),
    );
    const about = { documentId: document.id, threadId: thread!.id, commentId: first!.id };
    // An agent that mentions the person it works for is asking them: they are told as well.
    yield* notify(actor, mentions, { kind: "mentioned", ...about }, actor.viaAgent);
    // Someone mentioned has heard already.
    yield* notify(actor, [document.ownerId].filter((id) => !mentions.includes(id)), { kind: "thread_started", ...about });
    const [view] = yield* threadViews(actor, document, revisionId, [thread!]);
    return view!;
  });

/**
 * Replies to a thread. Replies are flat; replying does not change whether the thread is resolved.
 * People mentioned in the reply are told of the mention instead of the reply.
 */
export const reply = (actor: Actor, threadId: string, body: string) =>
  transaction(
    Effect.gen(function* () {
      const text = yield* checkBody(body);
      const mentions = yield* mentioned(actor, text);
      const thread = yield* findThread(actor, threadId);
      const before = yield* query((db) => db.selectDistinct({ authorId: comments.authorId }).from(comments).where(eq(comments.threadId, thread.id)));
      const [row] = yield* query((db) =>
        db
          .insert(comments)
          .values({ threadId: thread.id, authorId: actor.memberId, viaAgent: actor.viaAgent, clientName: actor.clientName, body: text })
          .returning(),
      );
      const about = { documentId: thread.documentId, threadId: thread.id, commentId: row!.id };
      // An agent that mentions the person it works for is asking them: they are told as well.
      yield* notify(actor, mentions, { kind: "mentioned", ...about }, actor.viaAgent);
      // Everyone else who started or replied in the thread so far hears about the reply.
      yield* notify(actor, [thread.authorId, ...before.map((c) => c.authorId)].filter((id) => !mentions.includes(id)), { kind: "replied", ...about });
      return commentView(actor, row!, yield* names(actor), []);
    }),
  );

/** Resolves (the thread's author, the document owner or an admin) or reopens (anyone) a thread. People only. */
export const setResolved = (actor: Actor, threadId: string, resolved: boolean) =>
  transaction(
    Effect.gen(function* () {
      yield* notAgent(actor, resolved ? "resolve comments; reply saying how you addressed it" : "reopen comments");
      const thread = yield* findThread(actor, threadId);
      const document = yield* findDocument(actor, thread.documentId);
      if (resolved && !mayResolve(actor, thread, document)) {
        return yield* new NotAllowed({ reason: "Only whoever started the thread, the document's owner or an admin can resolve it." });
      }
      let { resolvedAt, resolvedBy } = thread;
      if (resolved !== (resolvedAt !== null)) {
        resolvedAt = resolved ? new Date() : null;
        resolvedBy = resolved ? actor.memberId : null;
        yield* query((db) => db.update(commentThreads).set({ resolvedAt, resolvedBy }).where(eq(commentThreads.id, thread.id)));
        if (resolved) yield* notify(actor, [thread.authorId], { kind: "resolved", documentId: document.id, threadId: thread.id });
      }
      const people = yield* names(actor);
      return {
        id: thread.id,
        resolved: resolvedAt && resolvedBy ? { by: { id: resolvedBy, name: people.get(resolvedBy) ?? "Unknown" }, at: resolvedAt.toISOString() } : null,
      };
    }),
  );

/** Adds the member's emoji to a comment, or takes it away if it is already there. People only. */
export const toggleReaction = (actor: Actor, commentId: string, emoji: string) =>
  transaction(
    Effect.gen(function* () {
      yield* notAgent(actor, "react to comments");
      if (!(REACTIONS as ReadonlyArray<string>).includes(emoji)) {
        return yield* new InvalidInput({ reason: `Use one of ${REACTIONS.join(" ")}.` });
      }
      const comment = yield* findComment(actor, commentId);
      const mine = and(eq(commentReactions.commentId, comment.id), eq(commentReactions.memberId, actor.memberId), eq(commentReactions.emoji, emoji));
      const removed = yield* query((db) => db.delete(commentReactions).where(mine).returning({ id: commentReactions.id }));
      if (removed.length === 0) {
        yield* query((db) => db.insert(commentReactions).values({ commentId: comment.id, memberId: actor.memberId, emoji }).onConflictDoNothing());
      }
      const reactions = yield* reactionsFor(actor, [comment.id]);
      return { reactions: reactions.get(comment.id) ?? [] };
    }),
  );

/**
 * Deletes one's own comment. A thread's first comment takes the thread with it when nothing else is
 * left; while it has replies it stays, shown as deleted. People only.
 */
export const deleteComment = (actor: Actor, commentId: string) =>
  transaction(
    Effect.gen(function* () {
      yield* notAgent(actor, "delete comments");
      const comment = yield* findComment(actor, commentId);
      if (comment.authorId !== actor.memberId) return yield* new NotAllowed({ reason: "You can only delete your own comments." });

      const all = yield* query((db) =>
        db.select().from(comments).where(eq(comments.threadId, comment.threadId)).orderBy(asc(comments.createdAt), asc(comments.id)),
      );
      const [first, ...replies] = all;
      const remainingReplies = replies.filter((r) => r.id !== comment.id);
      const firstGone = first!.id === comment.id || first!.deletedAt !== null;

      if (firstGone && remainingReplies.length === 0) {
        yield* query((db) => db.delete(commentThreads).where(eq(commentThreads.id, comment.threadId)));
        return { threadDeleted: true };
      }
      if (first!.id === comment.id) {
        yield* query((db) => db.update(comments).set({ body: "", deletedAt: new Date() }).where(eq(comments.id, comment.id)));
        yield* query((db) => db.delete(commentReactions).where(eq(commentReactions.commentId, comment.id)));
      } else {
        yield* query((db) => db.delete(comments).where(eq(comments.id, comment.id)));
      }
      return { threadDeleted: false };
    }),
  );
