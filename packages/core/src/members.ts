import { type Actor, type ConnectedAgent, type Role, type TeamMember, InvalidInput, NotAllowed, NotFound } from "@specline/contract";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { agentsByMember, endConnectionsOf } from "./agents.ts";
import { user } from "./db/auth-schema.ts";
import { query, schema, transaction } from "./db/index.ts";

export type Member = typeof schema.members.$inferSelect;

const { members } = schema;
const active = isNull(members.removedAt);
/** Active members of the actor's workspace. Every read of `members` here goes through this. */
const inWorkspace = (actor: Actor) => and(eq(members.workspaceId, actor.workspaceId), active);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Adds someone to a workspace. For the `member:add` script and inviting; checks nothing. */
export const addMember = (workspaceId: string, input: { email: string; name: string; role: Role }) =>
  query((db) => db.insert(members).values({ ...input, workspaceId, email: input.email.toLowerCase() }).returning()).pipe(
    Effect.map((rows) => rows[0]!),
  );

/** Active members of the actor's workspace, by name. */
export const listMembers = (actor: Actor) => query((db) => db.select().from(members).where(inWorkspace(actor)).orderBy(members.name));

/**
 * The actor an agent works as for an active member, by ids it was handed earlier (an upload link):
 * marked as via agent. NotFound when the member was removed since, or never was in that workspace.
 */
export const agentActor = (workspaceId: string, memberId: string) =>
  (UUID.test(workspaceId) && UUID.test(memberId)
    ? query((db) => db.select().from(members).where(and(eq(members.id, memberId), eq(members.workspaceId, workspaceId), active)))
    : Effect.succeed([])
  ).pipe(
    Effect.flatMap(([member]) =>
      member
        ? Effect.succeed<Actor>({ workspaceId, memberId, name: member.name, role: member.role, viaAgent: true, clientName: null })
        : Effect.fail(new NotFound({ what: "member", id: memberId })),
    ),
  );

// ---------- Linking invites to accounts ----------

/** Whether to link invites to an account whose email is not verified. Off unless set: email-and-password proves nothing. */
export interface LinkOptions {
  trustUnverifiedEmails: boolean;
}

const UNTRUSTED: LinkOptions = { trustUnverifiedEmails: false };

/** Whether an account's email is proven enough to make it the person an invite was for. */
const emailProven = (account: { emailVerified: boolean }, options: LinkOptions) => account.emailVerified || options.trustUnverifiedEmails;

/**
 * Makes an account the person behind every active invite with its email (any letter case) that no
 * account has yet, in every workspace. Checks nothing about the email: see linkProvenInvites. Answers
 * how many it linked.
 */
export const linkInvites = (userId: string, email: string) =>
  query((db) =>
    db
      .update(members)
      .set({ userId })
      .where(and(eq(members.email, email.trim().toLowerCase()), active, isNull(members.userId)))
      .returning({ id: members.id }),
  ).pipe(Effect.map((rows) => rows.length));

/** linkInvites for a new account, only when its email is proven. Otherwise links nothing. */
export const linkProvenInvites = (account: { id: string; email: string; emailVerified: boolean }, options: LinkOptions) =>
  emailProven(account, options) ? linkInvites(account.id, account.email) : Effect.succeed(0);

// ---------- Team settings ----------

const teamQuery = (actor: Actor) =>
  Effect.gen(function* () {
    const rows = yield* query((db) =>
      db
        .select({ member: members, joinedAt: user.createdAt })
        .from(members)
        .leftJoin(user, eq(user.id, members.userId))
        .where(inWorkspace(actor))
        .orderBy(members.name),
    );
    const agents = yield* agentsByMember(actor);
    return rows.map((row) => ({ ...row, agents: agents.get(row.member.id) ?? [] }));
  });

const toTeamMember = (row: { member: Member; joinedAt: Date | null; agents: ReadonlyArray<ConnectedAgent> }): TeamMember => ({
  id: row.member.id,
  name: row.member.name,
  email: row.member.email,
  role: row.member.role,
  invitedAt: row.member.createdAt.toISOString(),
  joinedAt: row.joinedAt?.toISOString() ?? null,
  agents: row.agents,
});

/** The team as the Settings page shows it: everyone active in the actor's workspace, whether they have signed in yet, and their agents. */
export const listTeam = (actor: Actor) => Effect.map(teamQuery(actor), (rows) => rows.map(toTeamMember));

const teamMember = (actor: Actor, id: string) =>
  Effect.flatMap(teamQuery(actor), (rows) => {
    const row = rows.find((r) => r.member.id === id);
    return row ? Effect.succeed(toTeamMember(row)) : Effect.fail(new NotFound({ what: "member", id }));
  });

const adminOnly = (actor: Actor) =>
  actor.viaAgent || actor.role !== "admin" ? Effect.fail(new NotAllowed({ reason: "Only an admin can change the team." })) : Effect.void;

/** An active member of the actor's workspace. One elsewhere is not found. */
const findActive = (actor: Actor, id: string) =>
  Effect.gen(function* () {
    const rows = UUID.test(id) ? yield* query((db) => db.select().from(members).where(and(eq(members.id, id), inWorkspace(actor)))) : [];
    return rows[0] ?? (yield* new NotFound({ what: "member", id }));
  });

/** Fails when taking `memberId` out of the workspace's admins would leave none. Locks the admin rows until the transaction ends. */
const keepAnAdmin = (actor: Actor, memberId: string, reason: string) =>
  Effect.gen(function* () {
    const others = yield* query((db) =>
      db.select({ id: members.id }).from(members).where(and(eq(members.role, "admin"), inWorkspace(actor), ne(members.id, memberId))).for("update"),
    );
    if (others.length === 0) return yield* new NotAllowed({ reason });
  });

/**
 * Invites someone. Admins only. Someone who was removed comes back with their old history. When an
 * account with that email exists and its email is proven, it is linked at once; otherwise the invite
 * waits for an account to sign up with that email.
 */
export const inviteMember = (actor: Actor, input: { email: string; name: string; role: Role }, options: LinkOptions = UNTRUSTED) =>
  transaction(
    Effect.gen(function* () {
      yield* adminOnly(actor);
      const email = input.email.trim().toLowerCase();
      const name = input.name.trim();
      if (!name) return yield* new InvalidInput({ reason: "Give their name." });
      // The same email in another workspace is another person.
      const [existing] = yield* query((db) =>
        db.select().from(members).where(and(eq(members.workspaceId, actor.workspaceId), eq(members.email, email))),
      );
      if (existing && !existing.removedAt) return yield* new InvalidInput({ reason: `${existing.name} <${email}> is already in the team.` });
      const row = existing
        ? (yield* query((db) => db.update(members).set({ name, role: input.role, removedAt: null }).where(eq(members.id, existing.id)).returning()))[0]!
        : yield* addMember(actor.workspaceId, { email, name, role: input.role });
      const id = row.id;
      if (!row.userId) {
        const [account] = yield* query((db) =>
          db.select({ id: user.id, emailVerified: user.emailVerified }).from(user).where(eq(sql`lower(${user.email})`, email)).limit(1),
        );
        if (account && emailProven(account, options)) yield* query((db) => db.update(members).set({ userId: account.id }).where(eq(members.id, id)));
      }
      // Just written in this transaction, so it is there.
      return yield* Effect.orDie(teamMember(actor, id));
    }),
  );

/** Changes a member's role. Admins only; the workspace always keeps an admin. */
export const changeRole = (actor: Actor, memberId: string, role: Role) =>
  transaction(
    Effect.gen(function* () {
      yield* adminOnly(actor);
      const member = yield* findActive(actor, memberId);
      if (member.role === "admin" && role !== "admin") {
        yield* keepAnAdmin(actor, member.id, `${member.name} is the only admin. Make someone else an admin first.`);
      }
      yield* query((db) => db.update(members).set({ role }).where(eq(members.id, member.id)));
      return yield* teamMember(actor, member.id);
    }),
  );

/**
 * Removes a member: they can no longer act in this workspace, and the agents they connected here are
 * disconnected. Their account stays signed in, since it may be in other workspaces; every request looks
 * up the membership, which they no longer have here. Their row stays so documents, revisions and
 * comments keep their name. Admins only; never the last admin.
 */
export const removeMember = (actor: Actor, memberId: string) =>
  transaction(
    Effect.gen(function* () {
      yield* adminOnly(actor);
      const member = yield* findActive(actor, memberId);
      if (member.role === "admin") {
        yield* keepAnAdmin(
          actor,
          member.id,
          member.id === actor.memberId ? "You are the only admin. Make someone else an admin before you leave." : `${member.name} is the only admin.`,
        );
      }
      yield* query((db) => db.update(members).set({ removedAt: new Date() }).where(eq(members.id, member.id)));
      yield* endConnectionsOf(member.id);
      return { id: member.id };
    }),
  );
