import { type Actor, type ConnectedAgent, InvalidInput, NotAllowed, NotFound } from "@specline/contract";
import { type SQL, and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken } from "./db/auth-schema.ts";
import { query, schema, transaction } from "./db/index.ts";
import { membershipsOf } from "./workspaces.ts";

const { agentNames, agentUsage, agentWorkspaces, members } = schema;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A connection (an account allowing a client) works as exactly one member: the one it is bound to.
 * The binding counts only while that member is active and is the same account's.
 */
const boundToItsAccount = and(eq(members.id, agentWorkspaces.memberId), eq(members.userId, agentWorkspaces.userId), isNull(members.removedAt));

/** Connected agents bound to members of the actor's workspace, with the member they act for, newest first. */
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
      .innerJoin(agentWorkspaces, and(eq(agentWorkspaces.userId, oauthConsent.userId), eq(agentWorkspaces.clientId, oauthConsent.clientId)))
      .innerJoin(members, boundToItsAccount)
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

/** The MCP clients the actor has allowed to act for them in this workspace, newest first. */
export const connectedAgents = (actor: Actor) =>
  Effect.map(agentRows(actor, eq(members.id, actor.memberId)), (rows) => rows.map((r) => r.agent));

/** The connected agents of every active member of the actor's workspace, by member id. Members without agents are absent. */
export const agentsByMember = (actor: Actor) =>
  Effect.map(agentRows(actor, undefined), (rows) => {
    const byMember = new Map<string, ConnectedAgent[]>();
    for (const { memberId, agent } of rows) byMember.set(memberId, [...(byMember.get(memberId) ?? []), agent]);
    return byMember;
  });

/**
 * Whether the actor has ever connected an agent here: one is bound to them now, or one has done
 * something as them. Revoked tokens do not count: they belong to the account, not to a workspace.
 */
export const everConnectedAgent = (actor: Actor) =>
  query((db) =>
    db
      .select({ one: sql`1` })
      .from(agentWorkspaces)
      .where(eq(agentWorkspaces.memberId, actor.memberId))
      .union(
        db
          .select({ one: sql`1` })
          .from(schema.events)
          .where(and(eq(schema.events.actorId, actor.memberId), eq(schema.events.viaAgent, true))),
      )
      .limit(1),
  ).pipe(Effect.map((found) => found.length > 0));

/**
 * Records that this client, allowed by this account, works as the actor's member. Binding again in
 * another workspace moves the connection there: one connection, one workspace. Refused when the
 * actor's member is not this account's.
 */
export const bindAgent = (actor: Actor, userId: string, clientId: string) =>
  transaction(
    Effect.gen(function* () {
      const [member] = yield* query((db) =>
        db
          .select({ id: members.id })
          .from(members)
          .where(and(eq(members.id, actor.memberId), eq(members.workspaceId, actor.workspaceId), eq(members.userId, userId), isNull(members.removedAt))),
      );
      if (!member) return yield* new NotFound({ what: "member", id: actor.memberId });
      const [client] = yield* query((db) => db.select({ id: oauthClient.clientId }).from(oauthClient).where(eq(oauthClient.clientId, clientId)));
      if (!client) return yield* new NotFound({ what: "agent", id: clientId });
      const [previous] = yield* query((db) =>
        db
          .select({ memberId: agentWorkspaces.memberId })
          .from(agentWorkspaces)
          .where(and(eq(agentWorkspaces.userId, userId), eq(agentWorkspaces.clientId, clientId)))
          .for("update"),
      );
      // Moving: the name and last use given where it worked before stay behind with that member, so drop them.
      if (previous && previous.memberId !== member.id) yield* forgetAgent(previous.memberId, clientId);
      yield* query((db) =>
        db
          .insert(agentWorkspaces)
          .values({ userId, clientId, memberId: member.id })
          .onConflictDoUpdate({ target: [agentWorkspaces.userId, agentWorkspaces.clientId], set: { memberId: member.id, createdAt: new Date() } }),
      );
      return { clientId };
    }),
  );

/**
 * The member a connection works as, to build its actor: the active member it is bound to, while the
 * account still allows the client. Null without consent or binding, or when that member was removed
 * or is not this account's. Access tokens are JWTs checked without the database, so the MCP endpoint
 * asks this on every call to make disconnecting and removal take effect at once.
 */
export const agentMember = (userId: string, clientId: string) =>
  query((db) =>
    db
      .select({ workspaceId: members.workspaceId, memberId: members.id, name: members.name, role: members.role })
      .from(agentWorkspaces)
      .innerJoin(oauthConsent, and(eq(oauthConsent.userId, agentWorkspaces.userId), eq(oauthConsent.clientId, agentWorkspaces.clientId)))
      .innerJoin(members, boundToItsAccount)
      .where(and(eq(agentWorkspaces.userId, userId), eq(agentWorkspaces.clientId, clientId)))
      .limit(1),
  ).pipe(Effect.map((rows) => rows[0] ?? null));

/**
 * TEMPORARY, until the consent page binds a connection when the person allows it (plan Task 13);
 * delete this and its one call in the Worker's `agentActor` then.
 *
 * A connection the account allowed that has no binding at all is bound to the account's first
 * workspace, the one the Worker picks for the web today. A connection that is bound already is left
 * alone, even to a removed member: that stays disconnected.
 */
export const bindOnFirstUse = (userId: string, clientId: string) =>
  transaction(
    Effect.gen(function* () {
      const [consent] = yield* query((db) =>
        db.select({ id: oauthConsent.id }).from(oauthConsent).where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId))).limit(1),
      );
      if (!consent) return;
      const [first] = yield* membershipsOf(userId);
      if (!first) return;
      yield* query((db) => db.insert(agentWorkspaces).values({ userId, clientId, memberId: first.memberId }).onConflictDoNothing());
    }),
  );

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

/** Drops what a member kept about an agent: its name and when it was last used. */
const forgetAgent = (memberId: string, clientId: string) =>
  Effect.forEach([agentNames, agentUsage], (table) =>
    query((db) => db.delete(table).where(and(eq(table.memberId, memberId), eq(table.clientId, clientId)))),
  );

/**
 * Ends a connection: its binding to the member, the member's name and last use for it, the account's
 * consent and the tokens issued under it. A connection works in one workspace only, so nothing here
 * serves another. Run inside a transaction.
 */
const endConnection = (binding: { userId: string; memberId: string; clientId: string }) =>
  Effect.gen(function* () {
    const { userId, memberId, clientId } = binding;
    yield* query((db) => db.delete(agentWorkspaces).where(and(eq(agentWorkspaces.userId, userId), eq(agentWorkspaces.clientId, clientId))));
    yield* forgetAgent(memberId, clientId);
    yield* query((db) => db.delete(oauthConsent).where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId))));
    const revoked = new Date();
    for (const table of [oauthRefreshToken, oauthAccessToken]) {
      yield* query((db) => db.update(table).set({ revoked }).where(and(eq(table.userId, userId), eq(table.clientId, clientId), isNull(table.revoked))));
    }
  });

/**
 * Disconnects an agent bound to an active member of the actor's workspace. One bound to anyone else,
 * in this workspace or another, is not found, and its consent and tokens are left alone.
 */
const disconnect = (actor: Actor, memberId: string, clientId: string) =>
  transaction(
    Effect.gen(function* () {
      const [binding] = UUID.test(memberId)
        ? yield* query((db) =>
            db
              .select({ userId: agentWorkspaces.userId, memberId: agentWorkspaces.memberId, clientId: agentWorkspaces.clientId })
              .from(agentWorkspaces)
              .innerJoin(members, boundToItsAccount)
              .where(and(eq(agentWorkspaces.memberId, memberId), eq(agentWorkspaces.clientId, clientId), eq(members.workspaceId, actor.workspaceId)))
              .for("update", { of: agentWorkspaces }),
          )
        : [];
      if (!binding) return yield* new NotFound({ what: "connected agent", id: clientId });
      yield* endConnection(binding);
      return { clientId };
    }),
  );

/**
 * Ends every connection bound to a member, for removing them from their workspace, and drops their
 * agents' names and last use. Connections the same account has in other workspaces are bound to
 * other members and stay. Run inside a transaction.
 */
export const endConnectionsOf = (memberId: string) =>
  Effect.gen(function* () {
    const bindings = yield* query((db) =>
      db
        .select({ userId: agentWorkspaces.userId, memberId: agentWorkspaces.memberId, clientId: agentWorkspaces.clientId })
        .from(agentWorkspaces)
        .where(eq(agentWorkspaces.memberId, memberId))
        .for("update"),
    );
    yield* Effect.forEach(bindings, endConnection, { discard: true });
    for (const table of [agentNames, agentUsage]) yield* query((db) => db.delete(table).where(eq(table.memberId, memberId)));
  });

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
