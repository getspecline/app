import { type Actor, type ConnectedAgent, type Role, type TeamMember, InvalidInput, NotAllowed, NotFound } from "@specline/contract";
import { and, eq, isNull, ne } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { agentsByMember } from "./agents.ts";
import { session, user } from "./db/auth-schema.ts";
import { query, schema, transaction } from "./db/index.ts";

export type Member = typeof schema.members.$inferSelect;

const { members } = schema;
const active = isNull(members.removedAt);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const addMember = (input: { email: string; name: string; role: Role }) =>
  query((db) => db.insert(members).values({ ...input, email: input.email.toLowerCase() }).returning()).pipe(
    Effect.map((rows) => rows[0]!),
  );

/** An active member by email. Removed members are not found, so they cannot create an account. */
export const memberByEmail = (email: string) =>
  query((db) => db.select().from(members).where(and(eq(members.email, email.toLowerCase()), active))).pipe(
    Effect.flatMap((rows) => (rows[0] ? Effect.succeed(rows[0]) : Effect.fail(new NotFound({ what: "member", id: email })))),
  );

/** The active member a signed-in user is. Null for strangers and removed members. */
export const memberByUserId = (userId: string) =>
  query((db) => db.select().from(members).where(and(eq(members.userId, userId), active))).pipe(
    Effect.map((rows) => rows[0] ?? null),
  );

/** Links a member to the auth user they signed in as. Only ever set once. */
export const linkUser = (memberId: string, userId: string) =>
  query((db) => db.update(members).set({ userId }).where(eq(members.id, memberId)));

/** Active members, by name. */
export const listMembers = query((db) => db.select().from(members).where(active).orderBy(members.name));

// ---------- Team settings ----------

const teamQuery = Effect.gen(function* () {
  const rows = yield* query((db) =>
    db
      .select({ member: members, joinedAt: user.createdAt })
      .from(members)
      .leftJoin(user, eq(user.id, members.userId))
      .where(active)
      .orderBy(members.name),
  );
  const agents = yield* agentsByMember;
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

/** The team as the Settings page shows it: everyone active, whether they have signed in yet, and their agents. */
export const listTeam = Effect.map(teamQuery, (rows) => rows.map(toTeamMember));

const teamMember = (id: string) =>
  Effect.flatMap(teamQuery, (rows) => {
    const row = rows.find((r) => r.member.id === id);
    return row ? Effect.succeed(toTeamMember(row)) : Effect.fail(new NotFound({ what: "member", id }));
  });

const adminOnly = (actor: Actor) =>
  actor.viaAgent || actor.role !== "admin" ? Effect.fail(new NotAllowed({ reason: "Only an admin can change the team." })) : Effect.void;

const findActive = (id: string) =>
  Effect.gen(function* () {
    const rows = UUID.test(id) ? yield* query((db) => db.select().from(members).where(and(eq(members.id, id), active))) : [];
    return rows[0] ?? (yield* new NotFound({ what: "member", id }));
  });

/** Fails when taking `memberId` out of the admins would leave none. Locks the admin rows until the transaction ends. */
const keepAnAdmin = (memberId: string, reason: string) =>
  Effect.gen(function* () {
    const others = yield* query((db) =>
      db.select({ id: members.id }).from(members).where(and(eq(members.role, "admin"), active, ne(members.id, memberId))).for("update"),
    );
    if (others.length === 0) return yield* new NotAllowed({ reason });
  });

/**
 * Invites someone: they can then create an account with that email. Admins only. Someone who was
 * removed comes back with their old history.
 */
export const inviteMember = (actor: Actor, input: { email: string; name: string; role: Role }) =>
  transaction(
    Effect.gen(function* () {
      yield* adminOnly(actor);
      const email = input.email.trim().toLowerCase();
      const name = input.name.trim();
      if (!name) return yield* new InvalidInput({ reason: "Give their name." });
      const [existing] = yield* query((db) => db.select().from(members).where(eq(members.email, email)));
      if (existing && !existing.removedAt) return yield* new InvalidInput({ reason: `${existing.name} <${email}> is already in the team.` });
      const id = existing
        ? (yield* query((db) => db.update(members).set({ name, role: input.role, removedAt: null }).where(eq(members.id, existing.id)).returning()))[0]!.id
        : (yield* addMember({ email, name, role: input.role })).id;
      // Just written in this transaction, so it is there.
      return yield* Effect.orDie(teamMember(id));
    }),
  );

/** Changes a member's role. Admins only; the workspace always keeps an admin. */
export const changeRole = (actor: Actor, memberId: string, role: Role) =>
  transaction(
    Effect.gen(function* () {
      yield* adminOnly(actor);
      const member = yield* findActive(memberId);
      if (member.role === "admin" && role !== "admin") {
        yield* keepAnAdmin(member.id, `${member.name} is the only admin. Make someone else an admin first.`);
      }
      yield* query((db) => db.update(members).set({ role }).where(eq(members.id, member.id)));
      return yield* teamMember(member.id);
    }),
  );

/**
 * Removes a member: they are signed out and can no longer sign in or connect agents. Their row stays
 * so documents, revisions and comments keep their name. Admins only; never the last admin.
 */
export const removeMember = (actor: Actor, memberId: string) =>
  transaction(
    Effect.gen(function* () {
      yield* adminOnly(actor);
      const member = yield* findActive(memberId);
      if (member.role === "admin") {
        yield* keepAnAdmin(
          member.id,
          member.id === actor.memberId ? "You are the only admin. Make someone else an admin before you leave." : `${member.name} is the only admin.`,
        );
      }
      yield* query((db) => db.update(members).set({ removedAt: new Date() }).where(eq(members.id, member.id)));
      if (member.userId) yield* query((db) => db.delete(session).where(eq(session.userId, member.userId!)));
      return { id: member.id };
    }),
  );
