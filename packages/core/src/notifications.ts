import { type Actor, type Inbox, type NotificationKind, NotFound } from "@specline/contract";
import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { query, schema } from "./db/index.ts";

const { notifications, members, documents } = schema;

/** How many notifications the inbox shows. Older ones stay in the table but are not listed. */
const INBOX_SIZE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Tells each recipient about what the actor just did. Run inside the action's transaction. Never the
 * actor themselves (nor when their own agent acted), never removed members, and never anyone outside
 * the actor's workspace (a stray id from elsewhere is dropped). With `toSelf`, the
 * actor is told too: an agent mentioning the person it works for is asking them something.
 */
export const notify = (
  actor: Actor,
  recipientIds: Iterable<string | null | undefined>,
  what: { kind: NotificationKind; documentId: string; threadId?: string | null; commentId?: string | null },
  toSelf = false,
) =>
  Effect.gen(function* () {
    const wanted = [...new Set(recipientIds)].filter((id): id is string => !!id && (toSelf || id !== actor.memberId));
    if (wanted.length === 0) return;
    const active = yield* query((db) =>
      db
        .select({ id: members.id })
        .from(members)
        .where(and(inArray(members.id, wanted), eq(members.workspaceId, actor.workspaceId), isNull(members.removedAt))),
    );
    if (active.length === 0) return;
    yield* query((db) =>
      db.insert(notifications).values(
        active.map((m) => ({
          recipientId: m.id,
          kind: what.kind,
          documentId: what.documentId,
          threadId: what.threadId ?? null,
          commentId: what.commentId ?? null,
          actorId: actor.memberId,
          viaAgent: actor.viaAgent,
          clientName: actor.clientName,
        })),
      ),
    );
  });

const unreadCount = (actor: Actor) =>
  query((db) =>
    db
      .select({ n: count() })
      .from(notifications)
      .where(and(eq(notifications.recipientId, actor.memberId), isNull(notifications.readAt))),
  ).pipe(Effect.map(([row]) => row?.n ?? 0));

/** The member's newest notifications, newest first, and how many of all of theirs are unread. */
export const listNotifications = (actor: Actor) =>
  Effect.gen(function* () {
    const rows = yield* query((db) =>
      db
        .select({
          n: notifications,
          document: { id: documents.id, slug: documents.slug, title: documents.title },
          actor: { id: members.id, name: members.name },
        })
        .from(notifications)
        .innerJoin(documents, eq(documents.id, notifications.documentId))
        .innerJoin(members, eq(members.id, notifications.actorId))
        .where(eq(notifications.recipientId, actor.memberId))
        .orderBy(desc(notifications.createdAt), desc(notifications.id))
        .limit(INBOX_SIZE),
    );
    const unread = yield* unreadCount(actor);
    return {
      notifications: rows.map(({ n, document, actor }) => ({
        id: n.id,
        kind: n.kind,
        document,
        threadId: n.threadId,
        commentId: n.commentId,
        actor,
        viaAgent: n.viaAgent,
        clientName: n.clientName,
        createdAt: n.createdAt.toISOString(),
        readAt: n.readAt?.toISOString() ?? null,
      })),
      unread,
    } satisfies Inbox;
  });

/** Marks one of the member's own notifications read. Someone else's is not found. */
export const markNotificationRead = (actor: Actor, id: string) =>
  Effect.gen(function* () {
    const mine = and(eq(notifications.id, id), eq(notifications.recipientId, actor.memberId));
    const found = UUID.test(id) ? yield* query((db) => db.select({ readAt: notifications.readAt }).from(notifications).where(mine)) : [];
    if (found.length === 0) return yield* new NotFound({ what: "notification", id });
    if (found[0]!.readAt === null) yield* query((db) => db.update(notifications).set({ readAt: new Date() }).where(mine));
    return { unread: yield* unreadCount(actor) };
  });

export const markAllNotificationsRead = (actor: Actor) =>
  Effect.gen(function* () {
    yield* query((db) =>
      db
        .update(notifications)
        .set({ readAt: new Date() })
        .where(and(eq(notifications.recipientId, actor.memberId), isNull(notifications.readAt))),
    );
    return { unread: 0 };
  });
