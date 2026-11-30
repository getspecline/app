import { type Actor, type ConnectedAgent, InvalidInput, NotAllowed, NotFound } from "@specline/contract";
import { type SQL, and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken } from "./db/auth-schema.ts";
import { query, schema, transaction } from "./db/index.ts";

const { agentNames, agentUsage, members } = schema;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The account of a member of the actor's workspace. Null for a member elsewhere, an unknown one, or one who never signed in. */
const userIdOf = (actor: Actor, memberId: string) =>
  UUID.test(memberId)
    ? query((db) =>
        db
          .select({ userId: members.userId })
          .from(members)
          .where(and(eq(members.id, memberId), eq(members.workspaceId, actor.workspaceId))),
      ).pipe(Effect.map((rows) => rows[0]?.userId ?? null))
    : Effect.succeed(null);

/**
 * Connected agents of the actor's workspace's members with the member they act for, newest first.
 * Matched by account for now: a person in two workspaces sees their agents in both until each
 * connection is bound to one workspace.
 */
const agentRows = (actor: Actor, where: SQL | undefined) =>
  query((db) =>
    db
      .select({
        memberId: members.id,
        clientId: oauthClient.clientId,
        clientName: oauthClient.name,
        customName: agentNames.name,
        connectedAt: oauthConsent.createdAt,
        lastUsedAt: agentUsage.lastUsedAt,
      })
      .from(oauthConsent)
      .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
      .innerJoin(members, eq(members.userId, oauthConsent.userId))
      .leftJoin(agentNames, and(eq(agentNames.memberId, members.id), eq(agentNames.clientId, oauthConsent.clientId)))
      .leftJoin(agentUsage, and(eq(agentUsage.memberId, members.id), eq(agentUsage.clientId, oauthConsent.clientId)))
      .where(and(eq(members.workspaceId, actor.workspaceId), where))
      .orderBy(desc(oauthConsent.createdAt)),
  ).pipe(
    Effect.map((rows) =>
      rows.map((r) => {
        const clientName = r.clientName ?? r.clientId;
        const agent: ConnectedAgent = {
          name: r.customName ?? clientName,
          clientName,
          clientId: r.clientId,
          connectedAt: r.connectedAt.toISOString(),
          lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
        };
        return { memberId: r.memberId, agent };
      }),
    ),
  );

/** The MCP clients the actor has allowed to act for them, newest first. */
export const connectedAgents = (actor: Actor) =>
  Effect.map(agentRows(actor, eq(members.id, actor.memberId)), (rows) => rows.map((r) => r.agent));

/** The connected agents of every active member of the actor's workspace, by member id. Members without agents are absent. */
export const agentsByMember = (actor: Actor) =>
  Effect.map(agentRows(actor, isNull(members.removedAt)), (rows) => {
    const byMember = new Map<string, ConnectedAgent[]>();
    for (const { memberId, agent } of rows) byMember.set(memberId, [...(byMember.get(memberId) ?? []), agent]);
    return byMember;
  });

/**
 * Whether the actor has ever connected an agent, even if they have since disconnected it. Revoked
 * refresh tokens stay behind, and work done via an agent leaves events.
 */
export const everConnectedAgent = (actor: Actor) =>
  Effect.gen(function* () {
    const memberId = actor.memberId;
    const userId = yield* userIdOf(actor, memberId);
    if (!userId) return false;
    const found = yield* query((db) =>
      db
        .select({ one: sql`1` })
        .from(oauthConsent)
        .where(eq(oauthConsent.userId, userId))
        .union(db.select({ one: sql`1` }).from(oauthRefreshToken).where(eq(oauthRefreshToken.userId, userId)))
        .union(
          db
            .select({ one: sql`1` })
            .from(schema.events)
            .where(and(eq(schema.events.actorId, memberId), eq(schema.events.viaAgent, true))),
        )
        .limit(1),
    );
    return found.length > 0;
  });

/**
 * Whether the user still allows this client to act for them. Access tokens are JWTs checked without
 * the database, so the MCP endpoint asks this on every call to make disconnecting take effect at once.
 */
export const agentConnected = (userId: string, clientId: string) =>
  query((db) =>
    db.select({ id: oauthConsent.id }).from(oauthConsent).where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId))).limit(1),
  ).pipe(Effect.map((rows) => rows.length > 0));

/** How stale the stored "last used" may get before an MCP call writes it again. */
const USE_THROTTLE_MS = 60_000;

/**
 * Notes that the actor's agent just made an MCP call. Called on every call, but the row is only
 * written when the stored time is more than a minute old, so a busy agent does not write constantly.
 */
export const recordAgentUse = (actor: Actor, clientId: string, at: Date = new Date()) =>
  query((db) =>
    db
      .insert(agentUsage)
      .values({ memberId: actor.memberId, clientId, lastUsedAt: at })
      .onConflictDoUpdate({
        target: [agentUsage.memberId, agentUsage.clientId],
        set: { lastUsedAt: at },
        setWhere: lt(agentUsage.lastUsedAt, new Date(at.getTime() - USE_THROTTLE_MS)),
      }),
  ).pipe(Effect.asVoid);

const MAX_NAME = 60;

/**
 * Names an agent the actor connected, e.g. "Claude Code on my laptop". Null goes back to the client
 * name. Past work keeps the client name it was attributed with.
 */
export const renameAgent = (actor: Actor, clientId: string, name: string | null) =>
  transaction(
    Effect.gen(function* () {
      const trimmed = name?.trim() ?? null;
      if (trimmed !== null && (trimmed.length === 0 || trimmed.length > MAX_NAME)) {
        return yield* new InvalidInput({ reason: `Give the agent a name of 1 to ${MAX_NAME} characters.` });
      }
      const [current] = yield* connectedAgents(actor).pipe(Effect.map((agents) => agents.filter((a) => a.clientId === clientId)));
      if (!current) return yield* new NotFound({ what: "connected agent", id: clientId });
      const key = and(eq(agentNames.memberId, actor.memberId), eq(agentNames.clientId, clientId));
      if (trimmed === null) {
        yield* query((db) => db.delete(agentNames).where(key));
      } else {
        yield* query((db) =>
          db
            .insert(agentNames)
            .values({ memberId: actor.memberId, clientId, name: trimmed })
            .onConflictDoUpdate({ target: [agentNames.memberId, agentNames.clientId], set: { name: trimmed, updatedAt: new Date() } }),
        );
      }
      return { ...current, name: trimmed ?? current.clientName } satisfies ConnectedAgent;
    }),
  );

/**
 * Disconnects an agent of a member of the actor's workspace: removes the member's consent, its name
 * and last use, and revokes the tokens issued to it for them. A member elsewhere is not found.
 */
const disconnect = (actor: Actor, memberId: string, clientId: string) =>
  transaction(
    Effect.gen(function* () {
      const userId = yield* userIdOf(actor, memberId);
      const removed = userId
        ? yield* query((db) =>
            db.delete(oauthConsent).where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId))).returning({ id: oauthConsent.id }),
          )
        : [];
      if (removed.length === 0) return yield* new NotFound({ what: "connected agent", id: clientId });
      for (const table of [agentNames, agentUsage]) {
        yield* query((db) => db.delete(table).where(and(eq(table.memberId, memberId), eq(table.clientId, clientId))));
      }
      const revoked = new Date();
      for (const table of [oauthRefreshToken, oauthAccessToken]) {
        yield* query((db) =>
          db.update(table).set({ revoked }).where(and(eq(table.userId, userId!), eq(table.clientId, clientId), isNull(table.revoked))),
        );
      }
      return { clientId };
    }),
  );

/** Disconnects one of the actor's own agents. */
export const disconnectAgent = (actor: Actor, clientId: string) => disconnect(actor, actor.memberId, clientId);

/** Disconnects a team member's agent. Anyone may disconnect their own; only an admin someone else's in their workspace. */
export const disconnectMemberAgent = (actor: Actor, memberId: string, clientId: string) =>
  Effect.gen(function* () {
    if (memberId !== actor.memberId && (actor.viaAgent || actor.role !== "admin")) {
      return yield* new NotAllowed({ reason: "Only an admin can disconnect someone else's agent." });
    }
    return yield* disconnect(actor, memberId, clientId);
  });
