import { type Actor, type Membership, type Role, type Workspace, APP_PATHS, InvalidInput, NotAllowed } from "@specline/contract";
import { and, asc, eq, isNull, like, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { query, schema, transaction } from "./db/index.ts";
import { slugify } from "./documents.ts";

const { workspaces, members } = schema;
const MAX_NAME = 60;

const DEMO_SLUG = "demo";

/** Addresses no new workspace gets: the app's own first path segments, and the demo account's. */
export const RESERVED_SLUGS: readonly string[] = [...APP_PATHS, DEMO_SLUG];

const checkName = (name: string) =>
  Effect.gen(function* () {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > MAX_NAME) return yield* new InvalidInput({ reason: `Give the workspace a name of 1 to ${MAX_NAME} characters.` });
    return trimmed;
  });

/** An address nobody has: the name as a slug, numbered when it is taken or reserved. */
const freeSlug = (name: string) =>
  Effect.gen(function* () {
    // slugify falls back to "document" for a name with no letters or digits; a workspace falls back to "workspace".
    const base = /[a-z0-9]/.test(name.toLowerCase().normalize("NFKD")) ? slugify(name) : "workspace";
    const taken = new Set((yield* query((db) => db.select({ slug: workspaces.slug }).from(workspaces).where(like(workspaces.slug, `${base}%`)))).map((r) => r.slug));
    for (const reserved of RESERVED_SLUGS) taken.add(reserved);
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base}-${n}`)) n++;
    return `${base}-${n}`;
  });

const toMembership = (row: { workspace: typeof workspaces.$inferSelect; member: typeof members.$inferSelect }): Membership => ({
  workspace: { id: row.workspace.id, slug: row.workspace.slug, name: row.workspace.name },
  memberId: row.member.id,
  name: row.member.name,
  role: row.member.role,
});

/** Creates a workspace. The account that creates it becomes its first member and admin. */
export const createWorkspace = (user: { id: string; name: string; email: string }, name: string) =>
  transaction(
    Effect.gen(function* () {
      const trimmed = yield* checkName(name);
      // Someone creating a workspace with the same name at the same moment can take the free slug
      // first; the insert then does nothing, and the next free slug is tried.
      let workspace: typeof workspaces.$inferSelect | undefined;
      while (!workspace) {
        const slug = yield* freeSlug(trimmed);
        [workspace] = yield* query((db) => db.insert(workspaces).values({ slug, name: trimmed }).onConflictDoNothing().returning());
      }
      const [member] = yield* query((db) =>
        db
          .insert(members)
          .values({ workspaceId: workspace!.id, email: user.email.toLowerCase(), name: user.name.trim() || user.email, role: "admin", userId: user.id })
          .returning(),
      );
      return toMembership({ workspace: workspace!, member: member! });
    }),
  );

const activeFor = (userId: string) => and(eq(members.userId, userId), isNull(members.removedAt));

/** The workspaces an account is an active member of, oldest first. */
export const membershipsOf = (userId: string) =>
  query((db) =>
    db
      .select({ workspace: workspaces, member: members })
      .from(members)
      .innerJoin(workspaces, eq(workspaces.id, members.workspaceId))
      .where(activeFor(userId))
      .orderBy(asc(workspaces.createdAt), asc(workspaces.slug)),
  ).pipe(Effect.map((rows) => rows.map(toMembership)));

/** Who an account is in one workspace. Null for a stranger, a removed member or an unknown workspace. */
export const membership = (userId: string, workspaceSlug: string) =>
  query((db) =>
    db
      .select({ workspace: workspaces, member: members })
      .from(members)
      .innerJoin(workspaces, eq(workspaces.id, members.workspaceId))
      .where(and(activeFor(userId), eq(workspaces.slug, workspaceSlug))),
  ).pipe(Effect.map((rows) => (rows[0] ? toMembership(rows[0]) : null)));

/** Renames the actor's workspace. Admins only, people only. Its address stays. */
export const renameWorkspace = (actor: Actor, name: string) =>
  Effect.gen(function* () {
    if (actor.viaAgent || actor.role !== "admin") return yield* new NotAllowed({ reason: "Only an admin can rename the workspace." });
    const trimmed = yield* checkName(name);
    const [row] = yield* query((db) => db.update(workspaces).set({ name: trimmed }).where(eq(workspaces.id, actor.workspaceId)).returning());
    return { id: row!.id, slug: row!.slug, name: row!.name } satisfies Workspace;
  });

/**
 * Makes sure the demo sign-in has a member to sign in as. When no workspace has a member with the
 * demo email, it makes a new "Demo" workspace (at `demo`, or the next free address when that is
 * taken) and puts the member there. It never joins a workspace it did not make, since anyone can
 * use the demo account. Safe to call on every sign-in.
 */
export const ensureDemoMember = (demo: { email: string; name: string; role: Role }) =>
  transaction(
    Effect.gen(function* () {
      // Two demo sign-ins at once would otherwise both find no member and make two workspaces.
      yield* query((db) => db.execute(sql`select pg_advisory_xact_lock(hashtext('specline.demo-member'))`));
      const email = demo.email.toLowerCase();
      const existing = yield* query((db) => db.select({ id: members.id }).from(members).where(eq(members.email, email)).limit(1));
      if (existing.length > 0) return;
      let [workspace] = yield* query((db) => db.insert(workspaces).values({ slug: DEMO_SLUG, name: "Demo" }).onConflictDoNothing().returning());
      while (!workspace) {
        const slug = yield* freeSlug("Demo");
        [workspace] = yield* query((db) => db.insert(workspaces).values({ slug, name: "Demo" }).onConflictDoNothing().returning());
      }
      yield* query((db) => db.insert(members).values({ workspaceId: workspace!.id, email, name: demo.name, role: demo.role }));
    }),
  );
