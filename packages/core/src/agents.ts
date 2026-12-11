import { type Actor, type ConnectedAgent, InvalidInput, NotAllowed, NotFound } from "@specline/contract";
import { type SQL, and, asc, desc, eq, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken } from "./db/auth-schema.ts";
import { query, schema, transaction } from "./db/index.ts";

const { agentAccess, agentNames, agentUsage, agentWorkspaces, members, workspaces } = schema;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A connection (an account allowing a client) works as the account's active members in the
 * workspaces it covers: every one, or the ones it is bound to. Join `oauthConsent`, `agentAccess`,
 * `members` and (left) `agentWorkspaces` with these, then filter with `covered`.
 */
const accessOfConsent = and(eq(agentAccess.userId, oauthConsent.userId), eq(agentAccess.clientId, oauthConsent.clientId));
const membersOfAccount = and(eq(members.userId, oauthConsent.userId), isNull(members.removedAt));
const bindingOfMember = and(
  eq(agentWorkspaces.userId, oauthConsent.userId),
  eq(agentWorkspaces.clientId, oauthConsent.clientId),
  eq(agentWorkspaces.memberId, members.id),
);
const covered = or(eq(agentAccess.allWorkspaces, true), isNotNull(agentWorkspaces.memberId));

/** Connected agents working as members of the actor's workspace, with the member they act for, newest first. */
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
      .innerJoin(agentAccess, accessOfConsent)
      .innerJoin(members, membersOfAccount)
      .leftJoin(agentWorkspaces, bindingOfMember)
      .leftJoin(agentNames, and(eq(agentNames.memberId, members.id), eq(agentNames.clientId, oauthConsent.clientId)))
      .leftJoin(agentUsage, and(eq(agentUsage.memberId, members.id), eq(agentUsage.clientId, oauthConsent.clientId)))
      .where(and(eq(members.workspaceId, actor.workspaceId), covered, where))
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
 * Whether the actor has ever connected an agent here: one works here as them now, or one has done
 * something as them. Access the person never allowed does not count, nor do revoked tokens: they
 * belong to the account, not to a workspace.
 */
export const everConnectedAgent = (actor: Actor) =>
  Effect.gen(function* () {
    if ((yield* connectedAgents(actor)).length > 0) return true;
    const acted = yield* query((db) =>
      db
        .select({ one: sql`1` })
        .from(schema.events)
        .where(and(eq(schema.events.actorId, actor.memberId), eq(schema.events.viaAgent, true)))
        .limit(1),
    );
    return acted.length > 0;
  });

/** Which workspaces an agent may work in: every one the account is in, including later ones, or the listed ones (slugs). */
export type AgentAccess = { readonly all: true } | { readonly all: false; readonly workspaces: ReadonlyArray<string> };

/**
 * Sets which of the account's workspaces this client works in once the account allows it, replacing
 * what an earlier authorization chose. The consent page sets it before the person's consent is
 * written, so it needs only a registered client and the account's own active memberships; it grants
 * nothing by itself (`agentMembers` needs the consent too). Workspaces dropped from the access lose
 * the agent's name and last use there.
 */
export const grantAgent = (userId: string, clientId: string, access: AgentAccess) =>
  transaction(
    Effect.gen(function* () {
      const [client] = yield* query((db) => db.select({ id: oauthClient.clientId }).from(oauthClient).where(eq(oauthClient.clientId, clientId)));
      if (!client) return yield* new NotFound({ what: "agent", id: clientId });
      const mine = yield* query((db) =>
        db
          .select({ memberId: members.id, slug: workspaces.slug })
          .from(members)
          .innerJoin(workspaces, eq(workspaces.id, members.workspaceId))
          .where(and(eq(members.userId, userId), isNull(members.removedAt))),
      );
      const slugs = access.all ? [] : [...new Set(access.workspaces)];
      if (!access.all && slugs.length === 0) return yield* new InvalidInput({ reason: "Pick at least one workspace for the agent." });
      const chosen = slugs.map((slug) => mine.find((m) => m.slug === slug));
      const unknown = slugs.find((_, i) => !chosen[i]);
      if (unknown !== undefined) return yield* new NotFound({ what: "workspace", id: unknown });
      const keep = new Set(access.all ? mine.map((m) => m.memberId) : chosen.map((m) => m!.memberId));

      const key = (table: typeof agentWorkspaces | typeof agentAccess) => and(eq(table.userId, userId), eq(table.clientId, clientId));
      const previous = yield* query((db) => db.select({ memberId: agentWorkspaces.memberId }).from(agentWorkspaces).where(key(agentWorkspaces)).for("update"));
      yield* Effect.forEach(previous.filter((p) => !keep.has(p.memberId)), (p) => forgetAgent(p.memberId, clientId), { discard: true });
      yield* query((db) => db.delete(agentWorkspaces).where(key(agentWorkspaces)));
      if (!access.all) {
        yield* query((db) => db.insert(agentWorkspaces).values([...keep].map((memberId) => ({ userId, clientId, memberId }))));
      }
      yield* query((db) =>
        db
          .insert(agentAccess)
          .values({ userId, clientId, allWorkspaces: access.all })
          .onConflictDoUpdate({ target: [agentAccess.userId, agentAccess.clientId], set: { allWorkspaces: access.all, createdAt: new Date() } }),
      );
      return { clientId };
    }),
  );

/**
 * The members a connection works as, one per workspace it covers, by workspace name: the account's
 * active members there, while the account still allows the client. Empty without consent or access.
 * Access tokens are JWTs checked without the database, so the MCP endpoint asks this on every call
 * to make disconnecting and removal take effect at once.
 */
export const agentMembers = (userId: string, clientId: string) =>
  query((db) =>
    db
      .select({
        workspaceId: members.workspaceId,
        workspaceSlug: workspaces.slug,
        workspaceName: workspaces.name,
        memberId: members.id,
        name: members.name,
        role: members.role,
      })
      .from(oauthConsent)
      .innerJoin(agentAccess, accessOfConsent)
      .innerJoin(members, membersOfAccount)
      .innerJoin(workspaces, eq(workspaces.id, members.workspaceId))
      .leftJoin(agentWorkspaces, bindingOfMember)
      .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId), covered))
      .orderBy(asc(workspaces.name), asc(workspaces.slug)),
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
 * Ends a connection everywhere: its access, its bindings, the account's consent and the tokens issued
 * under it. Run inside a transaction.
 */
const endConnection = (userId: string, clientId: string) =>
  Effect.gen(function* () {
    for (const table of [agentWorkspaces, agentAccess]) {
      yield* query((db) => db.delete(table).where(and(eq(table.userId, userId), eq(table.clientId, clientId))));
    }
    yield* query((db) => db.delete(oauthConsent).where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId))));
    const revoked = new Date();
    for (const table of [oauthRefreshToken, oauthAccessToken]) {
      yield* query((db) => db.update(table).set({ revoked }).where(and(eq(table.userId, userId), eq(table.clientId, clientId), isNull(table.revoked))));
    }
  });

/** Ends a connection that no longer covers any workspace: not all of them, and bound to none. Run inside a transaction. */
const endIfNowhere = (userId: string, clientId: string) =>
  Effect.gen(function* () {
    const [access] = yield* query((db) =>
      db.select({ all: agentAccess.allWorkspaces }).from(agentAccess).where(and(eq(agentAccess.userId, userId), eq(agentAccess.clientId, clientId))),
    );
    if (access?.all) return;
    const [bound] = yield* query((db) =>
      db
        .select({ one: sql`1` })
        .from(agentWorkspaces)
        .where(and(eq(agentWorkspaces.userId, userId), eq(agentWorkspaces.clientId, clientId)))
        .limit(1),
    );
    if (!bound) yield* endConnection(userId, clientId);
  });

/**
 * Takes one workspace (the member's) out of a connection, and drops the member's name and last use
 * for it. One covering every workspace keeps the account's other current workspaces, but no longer
 * those it joins later. A connection left with no workspace ends. Run inside a transaction.
 */
const leaveWorkspace = (userId: string, clientId: string, memberId: string) =>
  Effect.gen(function* () {
    const [access] = yield* query((db) =>
      db
        .select({ all: agentAccess.allWorkspaces })
        .from(agentAccess)
        .where(and(eq(agentAccess.userId, userId), eq(agentAccess.clientId, clientId)))
        .for("update"),
    );
    if (access?.all) {
      const others = yield* query((db) =>
        db
          .select({ memberId: members.id })
          .from(members)
          .where(and(eq(members.userId, userId), isNull(members.removedAt), ne(members.id, memberId))),
      );
      yield* query((db) => db.update(agentAccess).set({ allWorkspaces: false }).where(and(eq(agentAccess.userId, userId), eq(agentAccess.clientId, clientId))));
      if (others.length) {
        yield* query((db) => db.insert(agentWorkspaces).values(others.map((o) => ({ userId, clientId, memberId: o.memberId }))).onConflictDoNothing());
      }
    }
    yield* query((db) =>
      db.delete(agentWorkspaces).where(and(eq(agentWorkspaces.userId, userId), eq(agentWorkspaces.clientId, clientId), eq(agentWorkspaces.memberId, memberId))),
    );
    yield* forgetAgent(memberId, clientId);
    yield* endIfNowhere(userId, clientId);
  });

/**
 * Disconnects an agent from the actor's workspace, where it works as one of its active members. It
 * keeps working in the account's other workspaces; one left with none ends, with its consent and
 * tokens. One working as anyone else, here or elsewhere, is not found and left alone.
 */
const disconnect = (actor: Actor, memberId: string, clientId: string) =>
  transaction(
    Effect.gen(function* () {
      const [connection] = UUID.test(memberId)
        ? yield* query((db) =>
            db
              .select({ userId: agentAccess.userId })
              .from(oauthConsent)
              .innerJoin(agentAccess, accessOfConsent)
              .innerJoin(members, membersOfAccount)
              .leftJoin(agentWorkspaces, bindingOfMember)
              .where(and(eq(oauthConsent.clientId, clientId), eq(members.id, memberId), eq(members.workspaceId, actor.workspaceId), covered)),
          )
        : [];
      if (!connection) return yield* new NotFound({ what: "connected agent", id: clientId });
      yield* leaveWorkspace(connection.userId, clientId, memberId);
      return { clientId };
    }),
  );

/**
 * Takes a member's workspace out of every connection of theirs, for removing them from it, and drops
 * their agents' names and last use. Connections left with no workspace end; the same account's
 * connections keep working in its other workspaces. Run inside a transaction.
 */
export const endConnectionsOf = (memberId: string) =>
  Effect.gen(function* () {
    const bindings = yield* query((db) =>
      db
        .delete(agentWorkspaces)
        .where(eq(agentWorkspaces.memberId, memberId))
        .returning({ userId: agentWorkspaces.userId, clientId: agentWorkspaces.clientId }),
    );
    yield* Effect.forEach(bindings, (b) => endIfNowhere(b.userId, b.clientId), { discard: true });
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
