import { type Actor, type Feedback, type FeedbackKind, InvalidInput, NotAllowed } from "@specline/contract";
import { desc, eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { query, schema } from "./db/index.ts";

const { feedback, members } = schema;

const toFeedback = (row: { feedback: typeof feedback.$inferSelect; author: { id: string; name: string } }): Feedback => ({
  id: row.feedback.id,
  kind: row.feedback.kind,
  body: row.feedback.body,
  page: row.feedback.page,
  author: row.author,
  createdAt: row.feedback.createdAt.toISOString(),
});

/** Keeps what a person wrote to improve specline, with the page they sent it from. People only, not agents. */
export const sendFeedback = (actor: Actor, input: { kind: FeedbackKind; body: string; page?: string }) =>
  Effect.gen(function* () {
    if (actor.viaAgent) return yield* new NotAllowed({ reason: "Feedback comes from people. Ask the person you work for to send it." });
    const body = input.body.trim();
    if (!body) return yield* new InvalidInput({ reason: "Write what you would like improved." });
    const [row] = yield* query((db) =>
      db.insert(feedback).values({ workspaceId: actor.workspaceId, authorId: actor.memberId, kind: input.kind, body, page: input.page?.trim() || null }).returning(),
    );
    const [author] = yield* query((db) => db.select({ id: members.id, name: members.name }).from(members).where(eq(members.id, actor.memberId)));
    return toFeedback({ feedback: row!, author: author! });
  });

/** What the workspace sent, newest first. Admins only. */
export const listFeedback = (actor: Actor) =>
  Effect.gen(function* () {
    if (actor.viaAgent || actor.role !== "admin") return yield* new NotAllowed({ reason: "Only an admin can read the workspace's feedback." });
    const rows = yield* query((db) =>
      db
        .select({ feedback, author: { id: members.id, name: members.name } })
        .from(feedback)
        .innerJoin(members, eq(members.id, feedback.authorId))
        .where(eq(feedback.workspaceId, actor.workspaceId))
        .orderBy(desc(feedback.createdAt))
        .limit(200),
    );
    return rows.map(toFeedback);
  });
