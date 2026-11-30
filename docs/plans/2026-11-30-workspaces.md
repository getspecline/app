# Workspaces Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** One account can belong to several workspaces; anyone can sign up and create one; every spec, comment, file, member and agent connection belongs to exactly one workspace and cannot be seen from another.

**Architecture:** A `workspaces` table. `members` becomes "a person in a workspace" (one row per workspace), so every existing foreign key to a member is already workspace-scoped; `documents` and `files` gain `workspace_id`. `Actor` carries `workspaceId` and every core function takes an actor and filters by it. The web app puts the workspace's slug first in the URL and sends it with each API call in a header; the Worker turns session + slug into an actor. An agent connection is bound to one member row when the person allows it.

**Tech Stack:** Effect 4, Drizzle on Postgres (hand-finished SQL migration), Better Auth with its MCP plugin, vitest against real Postgres, React 19 with TanStack Router and Query.

Design: `docs/plans/2026-11-30-workspaces-mentions-state-design.md`, section 3.

---

## Read this first

**Decisions this plan makes** (beyond the design; raise any you disagree with before building)

1. **The workspace's address is fixed.** The slug is made from the name when the workspace is created and never changes; Settings renames the name only. Renaming an address would break every link and agent note that holds it.
2. **Your existing data** moves into one workspace named "Specline" at `/main`. You can rename it in Settings afterwards.
3. **API calls name the workspace in a header**, `x-specline-workspace: <slug>`, not in the path. The typed API contract and every endpoint path stay as they are.
4. **Invites are linked to an account only for a proven email.** With Google sign-in the email is proven. Local email-and-password proves nothing, so linking there needs `TRUST_UNVERIFIED_EMAILS=true` (set in `.env.example`, like `DEMO_SIGN_IN`; never on a real deployment).
5. **A person's name is per workspace**, as today: the name the admin typed when inviting, or the account's name for whoever creates the workspace.
6. **"Has this person ever connected an agent"** (the dashboard's onboarding) no longer looks at revoked tokens, because those belong to the account, not to a workspace. It is true while an agent is connected or once an agent has done something.
7. **Switching workspace reloads the page.** The query cache then never mixes two workspaces, and no query key has to change.

**The rule for core**

Every exported function in `packages/core/src` that reads or writes workspace data takes `actor: Actor` as its first argument and touches only rows of `actor.workspaceId`. There are no more actor-less reads. A row reached by id (a thread, a comment, a file, a member, a notification) is checked to belong to the actor's workspace before anything is done with it; one from another workspace is `NotFound`, never `NotAllowed` (do not reveal that it exists).

Tables and how each reaches its workspace:

| Table | Workspace through |
| --- | --- |
| `members`, `documents`, `files` | own `workspace_id` |
| `revisions`, `sections`, `reviews`, `events`, `comment_threads`, `notifications` | `document_id` → `documents` |
| `comments`, `comment_reactions` | thread → document |
| `agent_names`, `agent_usage`, `agent_workspaces` | `member_id` → `members` |

**How things are done here**

- Core functions run in `transaction(Effect.gen(...))` where they write, fail with tagged errors from `packages/contract/src/errors.ts` whose message says what to do next, and are tested against real Postgres, one fresh database per test file (`packages/core/src/test/db.ts`), no mocks.
- Core tests under load: `pnpm --filter @specline/core exec vitest run --no-file-parallelism --testTimeout 60000 --hookTimeout 60000` (append a file path for one file). Postgres: `pnpm db:up`.
- Migrations live in `packages/core/migrations`; `pnpm --filter @specline/core db:generate` writes one from `schema.ts`, `db:migrate` applies them. This plan's migration must be finished by hand (Task 1).

**Version control**

Use GitButler (`but`), never git write commands. This builds on the unmerged branches `spec-state-actions` and `mentions`, so the branch `workspaces` is stacked on `mentions`:

```bash
but branch new workspaces --anchor mentions
```

(If `--anchor` is refused as deprecated, the flag is `--above`.) One commit per task: `but diff`, then `but commit -b workspaces -m "<message>" <ids of only this task's changes>`. The tree holds uncommitted changes from other work: never commit, discard or modify them. End every message with a blank line and `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Do not push.

**Phases.** Each phase ends with every suite green and the app usable:

- **A (Tasks 1-5):** the data model and core, scoped. The Worker still serves one workspace (the first one the signed-in person is in), so nothing visible changes.
- **B (Tasks 6-8):** accounts and workspaces in the API: open sign-up, creating a workspace, the header, invites linked by email.
- **C (Tasks 9-11):** the web app: workspace in the URL, switcher, create page, workspace settings.
- **D (Tasks 12-13):** agents bound to a workspace at consent.
- **Task 14:** browser check and docs.

---

## Phase A: data model and core

### Task 1: Schema and migration

**Files:**
- Modify: `packages/core/src/db/schema.ts`
- Create: `packages/core/migrations/00NN_workspaces.sql` (generated, then edited), its snapshot and journal entry
- Modify: `packages/core/src/test/db.ts` only if the migration needs it (it should not)

**Step 1: Change the schema**

In `packages/core/src/db/schema.ts`, above `members`:

```ts
/** A company's or team's own space: its people, documents and files. The slug is its address and never changes. */
export const workspaces = pgTable("workspaces", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});
```

`members` becomes (note the two per-workspace unique indexes replacing the two global `unique()`s):

```ts
/**
 * A person in a workspace. One account can be a member of several workspaces, with one row in each.
 * `userId` links the Better Auth user once they have signed in with this email.
 */
export const members = pgTable(
  "members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id),
    email: text("email").notNull(),
    name: text("name").notNull(),
    role: text("role", { enum: ["admin", "member"] }).notNull().default("member"),
    userId: text("user_id"),
    createdAt: createdAt(),
    /** Set when an admin removes them. The row stays so their past work keeps a name. */
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("members_workspace_email_idx").on(t.workspaceId, t.email),
    uniqueIndex("members_workspace_user_idx").on(t.workspaceId, t.userId),
    index("members_user_idx").on(t.userId),
  ],
);
```

`documents`: add `workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id),` after `id`; change `slug: text("slug").notNull().unique()` to `slug: text("slug").notNull()`; and in the table's index list add `uniqueIndex("documents_workspace_slug_idx").on(t.workspaceId, t.slug)`.

`files`: add `workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id),` after `id`.

After `agentUsage`, add the binding of an agent connection to a workspace (used from Task 12; created now so there is one migration):

```ts
/**
 * Which workspace an agent connection works in: the member row the person chose when they allowed
 * the client. OAuth consent is per account and client; this says which of the account's workspaces.
 */
export const agentWorkspaces = pgTable(
  "agent_workspaces",
  {
    userId: text("user_id").notNull(),
    clientId: text("client_id").notNull().references(() => oauthClient.clientId, { onDelete: "cascade" }),
    memberId: uuid("member_id").notNull().references(() => members.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.clientId] })],
);
```

**Step 2: Generate, then finish the migration by hand**

Run: `pnpm --filter @specline/core db:generate --name workspaces`

The generated SQL adds `workspace_id ... NOT NULL` to tables that already hold rows, which fails. Rewrite the file so it runs in this order (keep drizzle's `--> statement-breakpoint` between statements, and keep its exact constraint and index names):

```sql
CREATE TABLE "workspaces" ( ... as generated ... );
--> statement-breakpoint
-- Everything that exists so far becomes one workspace. Nothing is made on an empty database.
INSERT INTO "workspaces" ("slug", "name")
SELECT 'main', 'Specline' WHERE EXISTS (SELECT 1 FROM "members");
--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "workspace_id" uuid;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "workspace_id" uuid;
--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "workspace_id" uuid;
--> statement-breakpoint
UPDATE "members" SET "workspace_id" = (SELECT "id" FROM "workspaces" WHERE "slug" = 'main');
--> statement-breakpoint
UPDATE "documents" SET "workspace_id" = (SELECT "id" FROM "workspaces" WHERE "slug" = 'main');
--> statement-breakpoint
UPDATE "files" SET "workspace_id" = (SELECT "id" FROM "workspaces" WHERE "slug" = 'main');
--> statement-breakpoint
ALTER TABLE "members" ALTER COLUMN "workspace_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "documents" ALTER COLUMN "workspace_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "files" ALTER COLUMN "workspace_id" SET NOT NULL;
--> statement-breakpoint
... the generated foreign keys, the dropped unique constraints on members.email, members.user_id and
    documents.slug, the new indexes, and CREATE TABLE "agent_workspaces" with its foreign keys ...
--> statement-breakpoint
-- Agents connected before workspaces existed keep working, in the one workspace there was.
INSERT INTO "agent_workspaces" ("user_id", "client_id", "member_id")
SELECT c."user_id", c."client_id", m."id"
FROM "oauth_consent" c
JOIN "members" m ON m."user_id" = c."user_id"
ON CONFLICT DO NOTHING;
```

Check the real table and column names of the consent table in `packages/core/src/db/auth-schema.ts` (`oauthConsent`) and use them. Do not touch the snapshot JSON by hand.

**Step 3: Prove the migration on data**

Run on a copy of the local database so real rows go through it:

```bash
docker compose exec -T postgres psql -U specline -c 'CREATE DATABASE specline_migrate TEMPLATE specline'
```

(If that fails because the database is in use, stop the Worker first, or dump and restore instead.) Then:

```bash
DATABASE_URL=postgres://specline:specline@localhost:5434/specline_migrate pnpm --filter @specline/core db:migrate
```

Expected: it applies. Check with `psql`: one row in `workspaces`; `select count(*) from members where workspace_id is null` is 0, likewise `documents` and `files`; `agent_workspaces` has one row per row of the consent table. Drop `specline_migrate` afterwards. Do not migrate the real local database yet; the code that needs the columns is not written (Task 5 does it).

**Step 4: Commit**

Message: `Add workspaces to the schema and move existing data into one`

The core suite does not pass after this task (inserts lack `workspace_id`); Tasks 2-4 fix that. Do not run the app between Task 1 and Task 5.

---

### Task 2: Workspaces in core, and the actor's workspace

**Files:**
- Modify: `packages/contract/src/model.ts` (`Actor`, new `Workspace`, `Membership`)
- Create: `packages/core/src/workspaces.ts`, `packages/core/src/workspaces.test.ts`
- Modify: `packages/core/src/index.ts`, `packages/core/src/documents.ts` (export `slugify`)
- Create: `packages/core/src/test/workspace.ts` (a test helper)

**Step 1: Contract**

In `packages/contract/src/model.ts`, `Actor` gains, after `memberId`:

```ts
  /** The workspace the actor is acting in. Everything they read or write belongs to it. */
  workspaceId: Schema.String,
```

and add near `Role`:

```ts
export const Workspace = Schema.Struct({ id: Schema.String, slug: Schema.String, name: Schema.String });
export type Workspace = typeof Workspace.Type;

/** One of the workspaces an account is in, and who they are there. */
export const Membership = Schema.Struct({ workspace: Workspace, memberId: Schema.String, name: Schema.String, role: Role });
export type Membership = typeof Membership.Type;
```

**Step 2: A test helper every core test will use**

Create `packages/core/src/test/workspace.ts`:

```ts
import type { Actor, Role } from "@specline/contract";
import * as Effect from "effect/Effect";
import { query, schema } from "../db/index.ts";

/** A workspace made directly, for tests. */
export const testWorkspace = (slug: string) =>
  query((db) => db.insert(schema.workspaces).values({ slug, name: slug }).returning()).pipe(Effect.map((rows) => rows[0]!));

/** A member made directly in a workspace, and the actor they are. */
export const testMember = (workspaceId: string, input: { email: string; name: string; role?: Role; userId?: string }) =>
  query((db) =>
    db
      .insert(schema.members)
      .values({ workspaceId, email: input.email, name: input.name, role: input.role ?? "member", userId: input.userId ?? null })
      .returning(),
  ).pipe(
    Effect.map(([row]): Actor => ({ workspaceId, memberId: row!.id, name: row!.name, role: row!.role, viaAgent: false, clientName: null })),
  );
```

**Step 3: Write the failing tests**

Create `packages/core/src/workspaces.test.ts`:

```ts
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { describe, expect, it } from "vitest";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";
import { createWorkspace, membership, membershipsOf, renameWorkspace } from "./workspaces.ts";

const db = await testDatabase();

const tag = async <A, E>(effect: Effect.Effect<A, E, any>) => {
  const exit = await db.exit(effect);
  if (Exit.isSuccess(exit)) return undefined;
  const reason = exit.cause.reasons.find((r) => r._tag === "Fail");
  return reason && "error" in reason ? (reason.error as { _tag: string })._tag : undefined;
};

const ada = { id: "user-ada", name: "Ada Lovelace", email: "Ada@Example.com" };

describe("createWorkspace", () => {
  it("makes the workspace and its first admin, the account that made it", async () => {
    const made = await db.run(createWorkspace(ada, "Acme Payments"));
    expect(made.workspace).toMatchObject({ slug: "acme-payments", name: "Acme Payments" });
    expect(made).toMatchObject({ name: "Ada Lovelace", role: "admin" });
    expect(await db.run(membership(ada.id, "acme-payments"))).toMatchObject({ memberId: made.memberId, role: "admin" });
  });

  it("gives a second workspace with the same name its own address", async () => {
    const again = await db.run(createWorkspace(ada, "Acme Payments"));
    expect(again.workspace.slug).toBe("acme-payments-2");
    expect((await db.run(membershipsOf(ada.id))).map((m) => m.workspace.slug)).toEqual(["acme-payments", "acme-payments-2"]);
  });

  it("refuses an empty name, and steps around addresses the app uses itself", async () => {
    expect(await tag(createWorkspace(ada, "   "))).toBe("InvalidInput");
    expect((await db.run(createWorkspace(ada, "Settings"))).workspace.slug).toBe("settings-2");
    expect((await db.run(createWorkspace(ada, "!!!"))).workspace.slug).toBe("workspace");
  });
});

describe("membership", () => {
  it("is null for a stranger, a removed member and an unknown workspace", async () => {
    const ws = await db.run(testWorkspace("lookups"));
    await db.run(testMember(ws.id, { email: "in@example.com", name: "In", userId: "user-in" }));
    expect(await db.run(membership("user-in", "lookups"))).toMatchObject({ name: "In", role: "member" });
    expect(await db.run(membership("user-out", "lookups"))).toBeNull();
    expect(await db.run(membership("user-in", "nowhere"))).toBeNull();
  });
});

describe("renameWorkspace", () => {
  it("lets an admin rename it and keeps the address", async () => {
    const ws = await db.run(testWorkspace("rename-me"));
    const admin = await db.run(testMember(ws.id, { email: "a@example.com", name: "A", role: "admin" }));
    const member = await db.run(testMember(ws.id, { email: "m@example.com", name: "M" }));
    expect(await db.run(renameWorkspace(admin, "  New Name  "))).toMatchObject({ slug: "rename-me", name: "New Name" });
    expect(await tag(renameWorkspace(member, "Mine"))).toBe("NotAllowed");
    expect(await tag(renameWorkspace({ ...admin, viaAgent: true, clientName: "Claude Code" }, "Agent's"))).toBe("NotAllowed");
    expect(await tag(renameWorkspace(admin, ""))).toBe("InvalidInput");
  });
});
```

Run: `pnpm --filter @specline/core exec vitest run --no-file-parallelism --testTimeout 60000 --hookTimeout 60000 src/workspaces.test.ts`
Expected: FAIL, the module does not exist.

**Step 4: Implement**

In `packages/core/src/documents.ts`, export `slugify` (it is the file's existing title-to-slug function).

Create `packages/core/src/workspaces.ts`:

```ts
import { type Actor, type Membership, type Workspace, InvalidInput, NotAllowed } from "@specline/contract";
import { and, asc, eq, isNull, like } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { query, schema, transaction } from "./db/index.ts";
import { slugify } from "./documents.ts";

const { workspaces, members } = schema;
const MAX_NAME = 60;

/** First path segments the web app and the Worker use themselves; a workspace cannot have one as its address. */
export const RESERVED_SLUGS = ["api", "mcp", "files", "assets", "login", "consent", "new", "specs", "settings", "agents", "_components"];

const checkName = (name: string) =>
  Effect.gen(function* () {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > MAX_NAME) return yield* new InvalidInput({ reason: `Give the workspace a name of 1 to ${MAX_NAME} characters.` });
    return trimmed;
  });

/** An address nobody has: the name as a slug, numbered when it is taken or reserved. */
const freeSlug = (name: string) =>
  Effect.gen(function* () {
    const base = slugify(name) || "workspace";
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
      const slug = yield* freeSlug(trimmed);
      const [workspace] = yield* query((db) => db.insert(workspaces).values({ slug, name: trimmed }).returning());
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
```

Export the module from `packages/core/src/index.ts`.

If `slugify("Settings")` gives something other than `settings`, or the numbering differs from the tests, the tests state the intent: adjust this module, not `slugify`.

**Step 5: Run**

Run the workspaces test file. Expected: PASS. (Other core test files still fail until Task 4; typecheck fails until Task 4 too, because `Actor` gained a field.)

**Step 6: Commit**

Message: `Create, find and rename workspaces in core`

---

### Task 3: An isolation test that fails for the right reasons

**Files:**
- Create: `packages/core/src/isolation.test.ts`

This file is the safety net for the whole feature: for each kind of thing, an actor from another workspace sees nothing and can change nothing. Write it against the signatures Task 4 will produce (every function takes an actor first). It fails now; Task 4 makes it pass.

```ts
import type { Actor } from "@specline/contract";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import { connectedAgents } from "./agents.ts";
import { deleteComment, listThreads, reply, setResolved, startThread, toggleReaction } from "./comments.ts";
import {
  createDocument,
  decide,
  getDocument,
  getTree,
  listDocuments,
  rejectDocument,
  reopenDocument,
  reportProgress,
  requestReview,
  searchDocuments,
  submitRevision,
  withdrawReview,
} from "./documents.ts";
import { getFile, saveFile } from "./files.ts";
import { changeRole, inviteMember, listMembers, listTeam, removeMember } from "./members.ts";
import { listNotifications, markNotificationRead } from "./notifications.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();

/** Acme's admin, who owns everything made here. */
let ana: Actor;
/** Acme's second member. */
let aki: Actor;
/** An admin of another workspace, Bolt. */
let bo: Actor;

let slug: string;
let documentId: string;
let threadId: string;
let commentId: string;
let fileId: string;

const spec = (title: string) => `---
title: ${title}
---

# Overview
Transfers above the limit wait for approval, says the zebrafinch.
`;

const tag = async <A, E>(effect: Effect.Effect<A, E, any>) => {
  const exit = await db.exit(effect);
  if (Exit.isSuccess(exit)) return "ok";
  const reason = exit.cause.reasons.find((r) => r._tag === "Fail");
  return reason && "error" in reason ? (reason.error as { _tag: string })._tag : "defect";
};

beforeAll(async () => {
  const acme = await db.run(testWorkspace("acme"));
  const bolt = await db.run(testWorkspace("bolt"));
  ana = await db.run(testMember(acme.id, { email: "ana@acme.example", name: "Ana", role: "admin", userId: "user-ana" }));
  aki = await db.run(testMember(acme.id, { email: "aki@acme.example", name: "Aki", userId: "user-aki" }));
  bo = await db.run(testMember(bolt.id, { email: "bo@bolt.example", name: "Bo", role: "admin", userId: "user-bo" }));

  const doc = await db.run(createDocument(ana, spec("Approval limits")));
  slug = doc.slug;
  documentId = doc.id;
  const thread = await db.run(startThread(aki, slug, { part: "design", section: "overview", body: "Per day?" }));
  threadId = thread.id;
  commentId = thread.comments[0]!.id;
  fileId = (await db.run(saveFile(ana, { filename: "shot.png", bytes: new Uint8Array([1, 2, 3]) }))).id;
});

describe("another workspace's documents", () => {
  it("are not listed, found, searched or in the tree", async () => {
    expect(await db.run(listDocuments(bo))).toEqual([]);
    expect(await db.run(getTree(bo))).toEqual([]);
    expect(await db.run(searchDocuments(bo, "zebrafinch"))).toEqual([]);
    expect(await tag(getDocument(bo, slug))).toBe("NotFound");
    expect(await tag(getDocument(bo, documentId))).toBe("NotFound");
  });

  it("cannot be revised, reviewed, moved or reported on", async () => {
    expect(await tag(submitRevision(bo, slug, spec("Hijacked")))).toBe("NotFound");
    expect(await tag(requestReview(bo, slug, []))).toBe("NotFound");
    expect(await tag(decide(bo, slug, "approved"))).toBe("NotFound");
    expect(await tag(withdrawReview(bo, slug))).toBe("NotFound");
    expect(await tag(rejectDocument(bo, slug))).toBe("NotFound");
    expect(await tag(reopenDocument(bo, slug))).toBe("NotFound");
    expect(await tag(reportProgress(bo, slug, "peeking"))).toBe("NotFound");
    expect((await db.run(getDocument(ana, slug))).document.title).toBe("Approval limits");
  });

  it("can share a slug and a parent name without touching each other", async () => {
    const theirs = await db.run(createDocument(bo, spec("Approval limits")));
    expect(theirs.slug).toBe(slug);
    expect((await db.run(listDocuments(bo))).map((d) => d.id)).toEqual([theirs.id]);
    // A parent is looked up in the writer's own workspace only.
    const child = `---\ntitle: Child\nparent: ${slug}\n---\n\n# Overview\nUnder the parent.\n`;
    const made = await db.run(createDocument(bo, child));
    expect((await db.run(getDocument(bo, made.id))).document.parentId).toBe(theirs.id);
  });
});

describe("another workspace's comments", () => {
  it("cannot be read, answered, resolved, reacted to or deleted", async () => {
    expect(await tag(listThreads(bo, documentId))).toBe("NotFound");
    expect(await tag(startThread(bo, documentId, { part: "design", section: "overview", body: "Hello" }))).toBe("NotFound");
    expect(await tag(reply(bo, threadId, "Hello"))).toBe("NotFound");
    expect(await tag(setResolved(bo, threadId, true))).toBe("NotFound");
    expect(await tag(toggleReaction(bo, commentId, "👍"))).toBe("NotFound");
    expect(await tag(deleteComment(bo, commentId))).toBe("NotFound");
    expect(await db.run(listThreads(ana, slug, { revision: "latest" }))).toHaveLength(1);
  });

  it("cannot mention or ask review of someone from another workspace", async () => {
    expect(await tag(startThread(ana, slug, { part: "design", section: "overview", body: `<@${bo.memberId}> hello` }))).toBe("InvalidInput");
    expect(await tag(requestReview(ana, slug, [bo.memberId]))).toBe("NotFound");
    expect(await tag(requestReview(ana, slug, ["bo@bolt.example"]))).toBe("NotFound");
  });
});

describe("another workspace's people, files and notifications", () => {
  it("are not listed, and cannot be changed", async () => {
    expect((await db.run(listMembers(bo))).map((m) => m.name)).toEqual(["Bo"]);
    expect((await db.run(listTeam(bo))).map((m) => m.name)).toEqual(["Bo"]);
    expect(await tag(changeRole(bo, aki.memberId, "admin"))).toBe("NotFound");
    expect(await tag(removeMember(bo, aki.memberId))).toBe("NotFound");
    expect(await db.run(connectedAgents(bo))).toEqual([]);
  });

  it("lets the same email be invited to both, as separate people", async () => {
    const invited = await db.run(inviteMember(bo, { email: "ana@acme.example", name: "Ana at Bolt", role: "member" }));
    expect(invited.id).not.toBe(ana.memberId);
    expect((await db.run(listTeam(ana))).map((m) => m.name).sort()).toEqual(["Aki", "Ana"]);
  });

  it("keeps the last-admin rule per workspace", async () => {
    // Bo is Bolt's only admin; Acme having an admin does not help.
    expect(await tag(removeMember(bo, bo.memberId))).toBe("NotAllowed");
  });

  it("hides files and notifications", async () => {
    expect(await tag(getFile(bo, fileId))).toBe("NotFound");
    expect((await db.run(getFile(aki, fileId))).filename).toBe("shot.png");
    const [n] = (await db.run(listNotifications(ana))).notifications;
    expect(n).toBeDefined();
    expect(await tag(markNotificationRead(bo, n!.id))).toBe("NotFound");
  });
});
```

Run it. Expected: FAIL to compile or run (signatures and filters are not there yet).

Commit with Task 4 (a failing test is not committed on its own).

---

### Task 4: Scope every core function

**Files:**
- Modify: `packages/core/src/documents.ts`, `comments.ts`, `members.ts`, `files.ts`, `agents.ts`, `notifications.ts`
- Modify: `packages/core/src/db/add-member.ts`, `packages/core/src/db/rebuild-sections.ts` (only if it reads members or documents by workspace-less lookups; it probably needs nothing)
- Modify: every existing `packages/core/src/*.test.ts` (fixtures)

Apply "The rule for core" from "Read this first". The new signatures (unchanged ones are not listed):

| Module | Before | After |
| --- | --- | --- |
| documents | `findDocument(idOrSlug)` | `findDocument(actor, idOrSlug)`; likewise the locking variant |
| documents | `listDocuments(actor \| null)` | `listDocuments(actor)` |
| documents | `getDocument(idOrSlug, { actor?, ... })` | `getDocument(actor, idOrSlug, options)`; drop `actor` from the options |
| documents | `getTree(root?)` | `getTree(actor, root?)` |
| documents | `searchDocuments(text, filters)` | `searchDocuments(actor, text, filters)` |
| members | `addMember(input)` | `addMember(workspaceId, input)` |
| members | `listMembers`, `listTeam` (values) | `listMembers(actor)`, `listTeam(actor)` |
| members | `memberByEmail`, `memberByUserId`, `linkUser` | removed; Task 7 replaces them (`membership`, `linkInvites`). Until then the Worker uses `membershipsOf` (Task 5) |
| files | `getFile(id)` | `getFile(actor, id)` |
| agents | `connectedAgents(memberId)`, `everConnectedAgent(memberId)`, `disconnectAgent(memberId, clientId)` | take `actor` instead of `memberId`; `agentsByMember` becomes `agentsByMember(actor)` |

Inside the modules:

- **documents.ts.** `findDocument` adds `eq(documents.workspaceId, actor.workspaceId)`. `createDocument` writes `workspaceId: actor.workspaceId`. `uniqueSlug` and `findParent` take the actor and look only in its workspace. `listDocuments`, `getTree`, `searchDocuments` filter on `documents.workspaceId`. `requestReview`'s member lookup adds `eq(members.workspaceId, actor.workspaceId)`. `summaryOf` passes the actor through. `movesFor` is unchanged.
- **comments.ts.** `findThread` and `findComment` join to `documents` and require `documents.workspaceId = actor.workspaceId`, so they take the actor. `names` (the id → name map) and `mentioned` (the mention check) filter members by workspace and take the actor. Every call to `findDocument` passes the actor.
- **members.ts.** `active` stays; add `inWorkspace(actor)` = `and(eq(members.workspaceId, actor.workspaceId), active)` and use it in `listMembers`, `teamQuery`, `findActive`, `keepAnAdmin`. `inviteMember` looks for an existing row with that email in the actor's workspace only, and inserts with the actor's `workspaceId`. Leave `removeMember`'s "delete this user's sessions" for Task 7.
- **files.ts.** `saveFile` writes `workspaceId: actor.workspaceId`; `getFile` adds the workspace filter.
- **agents.ts.** `agentRows` keeps its join on `members.userId = oauthConsent.userId` for now (Task 12 changes it to the binding) and every caller adds `eq(members.workspaceId, actor.workspaceId)`. `renameAgent` already takes an actor.
- **notifications.ts.** `notify`'s recipient check adds the actor's workspace, so a stray id from elsewhere is dropped. `listNotifications`, `markNotificationRead`, `markAllNotificationsRead` are scoped by `recipientId = actor.memberId` already; no change beyond what compiles.
- **add-member.ts.** Usage becomes `member:add <workspace-slug> <email> "<name>" [admin|member]`; it looks the workspace up by slug and fails with a clear message when there is none.

Existing tests: each file's `beforeAll` makes its people with `addMember({...})`. Replace that with one `testWorkspace("<file name>")` and `testMember(ws.id, {...})` per person (the helper returns the actor), and pass the actor wherever a function now wants one (`getDocument(id)` becomes `getDocument(ilse, id)`, and so on). Do not weaken any assertion.

**Run**

Run: the whole core suite.
Expected: PASS, including `isolation.test.ts` and `workspaces.test.ts`. If an isolation case fails, fix core, not the test. If you find a function the isolation test does not cover, add a case for it.

`pnpm typecheck` still fails in `apps/api` (old signatures); Task 5 fixes that.

**Commit**

Message: `Scope every core read and write to the actor's workspace` (include `isolation.test.ts`).

---

### Task 5: The Worker and MCP on the new core, one workspace for now

**Files:**
- Modify: `apps/api/src/worker.ts`, `apps/api/src/mcp.ts`, `apps/api/src/auth.ts`
- Modify: `scripts/mcp-smoke.ts` only if it calls core directly

The app keeps behaving as before: the signed-in person acts in the first workspace they are a member of.

- `asMember` in `worker.ts`: `const [mine] = session ? yield* membershipsOf(session.user.id) : []`; without one, `Unauthorized`. Build the actor from it: `{ workspaceId: mine.workspace.id, memberId: mine.memberId, name: mine.name, role: mine.role, viaAgent: false, clientName: null }`.
- `agentActor`: the same lookup by `claims.sub`, then `viaAgent: true`.
- Pass the actor to every core call that now wants one, in the handlers and in `mcp.ts` (`getDocument`, `getTree`, `searchDocuments`, `listMembers`, ...). The `me` handler reads its email through `listMembers(actor)` or a small query filtered by workspace, not an unscoped select.
- `fileHandler`: resolve the membership as `asMember` does and call `getFile(actor, id)`; `NotFound` stays a 404.
- `demoHandler`: before signing in, make sure the demo member exists: if no member has the demo email, find or create a workspace with slug `demo` (name "Demo") and insert the demo member there. Use a small core function `ensureDemoMember` in `workspaces.ts` rather than raw inserts in the Worker.
- `auth.ts`: the `user.create` hooks still call `memberByEmail` / `linkUser`, which are gone. For this task keep the invite-only behaviour with two small private queries in `auth.ts` (any active member row with that email exists → allowed; after creation, set `user_id` on every active member row with that email and no user). Task 7 replaces both.

**Now migrate the local database**

Run: `pnpm --filter @specline/core db:migrate`

**Run**

Run: the core suite, `pnpm --filter @specline/contract test`, `pnpm --filter @specline/ui test`, `pnpm typecheck`.
Expected: PASS.

With the Worker running: `bun scripts/mcp-smoke.ts`. Expected: it finishes as before.

**Commit**

Message: `Run the Worker and MCP on workspace-scoped core`

---

## Phase B: accounts and workspaces in the API

### Task 6: The workspace header, `me`, and creating a workspace

**Files:**
- Modify: `packages/contract/src/api.ts` (`Me`, new endpoints), `packages/contract/src/api.test.ts`
- Modify: `apps/api/src/worker.ts`

**Contract**

```ts
/** The signed-in account and the workspaces it is in. Needs no workspace header. */
export const Me = Schema.Struct({ name: Schema.String, email: Schema.String, workspaces: Schema.Array(Membership) });

/** Creates a workspace; the caller becomes its admin. Needs no workspace header. */
export const CreateWorkspace = HttpApiEndpoint.post("createWorkspace", "/api/workspaces", {
  payload: Schema.Struct({ name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(60)) }),
  success: Membership,
  error: [HttpApiError.Unauthorized, InvalidInput],
});

/** Renames the current workspace. Admins only. */
export const RenameWorkspace = HttpApiEndpoint.post("renameWorkspace", "/api/workspace/name", {
  payload: Schema.Struct({ name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(60)) }),
  success: Workspace,
  error: [HttpApiError.Unauthorized, NotAllowed, InvalidInput],
});
```

Put the two new endpoints in a `WorkspacesGroup` added to `Api`. In `api.test.ts`, add them where endpoints are checked.

**Worker**

- Add `asUser`: like `asMember` but resolves only the session (`{ id, name, email }` of the Better Auth user); `Unauthorized` without one.
- `asMember` now reads the header: `const slug = request.headers["x-specline-workspace"]`, then `membership(session.user.id, slug)`. No header, an unknown workspace or not a member → `Unauthorized`. (Remove the "first workspace" fallback from Task 5 here; the web app is updated in Task 9. Until then the app is broken in the browser, which is expected inside this phase: verify with tests and `curl`.)
- Handlers: `me` → `asUser`, answering name, email and `membershipsOf(user.id)`; `createWorkspace` → `asUser((user) => createWorkspace(user, payload.name))`; `renameWorkspace` → `asMember((actor) => renameWorkspace(actor, payload.name))`.
- `fileHandler` has no header (an `<img>` cannot send one): look the file's workspace up first, then require an active membership of the session's user in it. Add `getFileFor(userId, id)` to `files.ts` for this, with a test in `isolation.test.ts` (a user of another workspace gets `NotFound`), and use it instead of the Task 5 version.

**Check**

`pnpm --filter @specline/contract test && pnpm typecheck`, the core suite, then by hand with a session cookie from the browser: `GET /api/me` lists workspaces; `GET /api/documents` without the header is 401, with `-H 'x-specline-workspace: main'` is 200, with another slug is 401.

**Commit**

Message: `Name the workspace on each API call, and create workspaces`

---

### Task 7: Open sign-up, and invites linked by email

**Files:**
- Modify: `packages/core/src/members.ts` (`linkInvites`, `inviteMember`, `removeMember`), `packages/core/src/members.test.ts`
- Modify: `apps/api/src/auth.ts`, `apps/api/src/worker.ts` (settings), `.env.example`

**Tests first** (`members.test.ts`):

- `linkInvites(userId, email)` sets `userId` on every active member row with that email (any letter case) that has none, across workspaces; leaves rows already linked to another user and removed rows alone; returns how many it linked.
- `inviteMember` of an email whose account already exists (pass the lookup in: see below) links the new row at once.
- `removeMember` no longer signs the person out everywhere: it only ends their membership. (Their sessions belong to the account, which may be in other workspaces.) Remove the session deletion and assert the member row is removed and other workspaces' rows for the same user are untouched.

**Implement**

- `linkInvites` in `members.ts`.
- `inviteMember`: after inserting or restoring the row, if a Better Auth `user` with that email exists and its email counts as proven (`emailVerified` or the trust setting), set the row's `userId`. Core reads the `user` table through `./db/auth-schema.ts` as `teamQuery` already does. The trust setting reaches core as an argument: `inviteMember(actor, input, { trustUnverifiedEmails })`.
- `auth.ts`: delete the `before` hook (sign-up is open). The `after` hook calls `linkInvites(user.id, user.email)` when `user.emailVerified || settings.trustUnverifiedEmails`. Add `trustUnverifiedEmails: boolean` to `AuthSettings`, read in `worker.ts` from `TRUST_UNVERIFIED_EMAILS` (default false).
- `.env.example`: add, with a comment like the one on `DEMO_SIGN_IN`:

```
# Link invites to accounts whose email is not verified. Local only: email-and-password proves nothing.
TRUST_UNVERIFIED_EMAILS=true
```

Add the same line to the local `.env` and say so in the report (the file is not committed).

**Run**: the core suite, typecheck.

**Commit**

Message: `Open sign-up, and link invites to accounts by proven email`

---

### Task 8: Phase B check

Run every suite and typecheck. With the Worker running and `curl` (cookie jar): sign up a new account with an email nobody invited → succeeds; `GET /api/me` → no workspaces; `POST /api/workspaces {"name":"Second"}` → a membership with role admin; with its header, `GET /api/documents` → `[]`; with the `main` header → 401.

No commit unless something needed fixing.

---

## Phase C: the web app

### Task 9: The workspace in the URL and on every call

**Files:**
- Modify: `apps/web/src/api.ts`, `apps/web/src/main.tsx`, `apps/web/src/pages/Layout.tsx`
- Create: `apps/web/src/workspace.ts`
- Modify: every file under `apps/web/src` that links or navigates (22 places at the time of writing: `grep -rn 'to="/\|to: "/\|href="/\|location.href\|location.replace' apps/web/src`)

**`apps/web/src/workspace.ts`**

```ts
/** First path segments that are pages of the app itself, not workspaces. Keep in step with RESERVED_SLUGS in core. */
const OWN = new Set(["", "login", "consent", "new", "api", "mcp", "files", "assets"]);
const KEY = "specline.workspace";

/** The workspace the address bar is in, or null on pages outside any (sign-in, consent, creating one). */
export const currentWorkspace = (): string | null => {
  const first = window.location.pathname.split("/")[1] ?? "";
  return OWN.has(first) ? null : decodeURIComponent(first);
};

/** The workspace this browser was last in, to open at "/". */
export const lastWorkspace = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export const rememberWorkspace = (slug: string) => {
  try {
    localStorage.setItem(KEY, slug);
  } catch {
    // Private windows may refuse; the app then opens the first workspace instead.
  }
};
```

**`api.ts`**: every call carries the header. `call` gains an optional second argument `{ workspace?: string }` (the consent page names one explicitly); otherwise it uses `currentWorkspace()`. Add the header by providing a wrapped fetch to the client: in this Effect version check how `FetchHttpClient` takes a custom fetch (`FetchHttpClient.Fetch` as a service, or `transformClient` on `HttpApiClient.make`; read `node_modules/effect` rather than guessing) and send `x-specline-workspace` when there is a workspace.

**Routes (`main.tsx`)**

- `/login`, `/consent`, `/new` (Task 10) stay at the root.
- `/` : a route whose `beforeLoad` redirects to `/${lastWorkspace()}` when set; otherwise it renders a small component that loads `me` and goes to the first workspace, or to `/new` when there is none.
- `/$workspace` : the `app` layout route (`Layout`), with the children it has now: `/` (dashboard), `/specs`, `/specs/$slug`, `/settings` (+ `/team`, `/agents`, and `/workspace` from Task 11), `/agents` (redirect), `/_components`.
- Old addresses: `/specs`, `/specs/$slug` and `/settings/*` at the root redirect to the same path under `lastWorkspace()` (or to `/` when there is none), so links people saved keep working.

**`Layout.tsx`**

- `useMe()` now returns the account and its workspaces. Add `useMembership()`: the entry of `me.workspaces` whose slug is the `$workspace` route param.
- Signed out → the sign-in redirect as today. Signed in but not a member of this workspace (or it does not exist) → a plain "You are not in a workspace at this address" page with a link to `/`.
- On a valid workspace, call `rememberWorkspace(slug)`.
- The top bar's person is the membership (`memberId`, `name`).

**Everything else**: every `Link`, `navigate` and hard-coded path gains the workspace (`to="/$workspace/specs/$slug" params={{ workspace, slug }}`). The router's types flag each one; fix them all rather than casting. `SettingsTeam.tsx` and `Dashboard.tsx` use the membership where they used `me.id` / `me.role` / `me.name`. Notification links go to the current workspace. Leaving a workspace (removing yourself) goes to `/`, not `/login`.

**Run**: `pnpm typecheck`, `pnpm --filter @specline/ui test`.

**Commit**

Message: `Put the workspace in the address and on every API call`

---

### Task 10: Creating and switching workspaces

**Files:**
- Create: `apps/web/src/pages/NewWorkspace.tsx`
- Modify: `apps/web/src/main.tsx`, `apps/web/src/pages/Layout.tsx`, `apps/web/src/pages/Login.tsx`
- Modify: `packages/ui/src/app/TopBar.tsx` only if the switcher needs a slot it does not have (read it first)

- **`/new`**: `AuthLayout` (as the sign-in page), heading "Create your workspace", one field "Name" (required, 60 characters), a note "Its address will be made from the name and cannot be changed later.", button "Create workspace". On success: `rememberWorkspace(slug)` and `window.location.href = "/" + slug`. Shows the server's message on failure. Signed-out visitors go to sign-in with `next=/new`.
- **Switcher**: in the top bar's account menu, above "Sign out": the current workspace's name as the menu's header, then one item per other workspace (plain `<a href="/slug" role="menuitem">`, so the page reloads and the cache starts clean), then "Create workspace" (`<a href="/new">`). Nothing new in the bar itself when the person has one workspace.
- **Sign-in page**: replace "Only people invited to this workspace can sign in" with copy that fits open sign-up: when creating an account, "Create an account, then create a workspace or join one you were invited to."; when signing in, no note. After sign-in or sign-up, continue to `next` or `/` as today (the `/` route then picks the workspace or `/new`).

**Run**: `pnpm typecheck`.

**Commit**

Message: `Create a workspace, and switch between workspaces`

---

### Task 11: Workspace settings

**Files:**
- Create: `apps/web/src/pages/SettingsWorkspace.tsx`
- Modify: `apps/web/src/main.tsx`, `apps/web/src/pages/Settings.tsx` (its tabs)

A third tab in Settings, "Workspace", first in the row: the name in an editable field (admins; read-only text for members), and the address shown as text with the note "The address cannot be changed." Saving calls `api.workspaces.renameWorkspace`, then invalidates `["me"]`. Follow `SettingsTeam.tsx` for layout, errors and the admin check. The settings index redirect stays on Team.

**Run**: `pnpm typecheck`.

**Commit**

Message: `Rename the workspace in Settings`

---

## Phase D: agents

### Task 12: Bind an agent connection to a workspace

**Files:**
- Modify: `packages/core/src/agents.ts`, `packages/core/src/agents.test.ts`, `packages/core/src/isolation.test.ts`
- Modify: `packages/contract/src/api.ts`, `apps/api/src/worker.ts`

**Tests first** (`agents.test.ts`; read how the file makes a consent row for a user and client):

- `bindAgent(actor, userId, clientId)` records that this client works for this member; binding again in another workspace moves it (one connection, one workspace).
- `agentMember(userId, clientId)` answers the active member the connection is bound to, with its workspace; null when there is no consent, no binding, the member was removed, or the member is not this user's.
- `connectedAgents(actor)` lists only connections bound to members of the actor's workspace; a person in two workspaces with one agent sees it in one of them only.
- `disconnectAgent(actor, clientId)` removes the consent, the binding, the name and the last use, and revokes the tokens, only when the connection is bound to the actor's own member; otherwise `NotFound`.
- In `isolation.test.ts`: an admin of another workspace cannot disconnect or rename the agent (`NotFound`).

**Implement**

- `agentRows` joins `oauthConsent` → `agentWorkspaces` (user and client) → `members` (the bound member), instead of `members.userId = oauthConsent.userId`.
- `bindAgent`, `agentMember` as tested. `agentConnected(userId, clientId)` can go: `agentMember` answers it.
- `everConnectedAgent(actor)`: a binding for the member exists, or an event of theirs with `viaAgent`.
- Endpoint: `POST /api/agents/:clientId/workspace` (no payload; the workspace is the header's), `asMember((actor) => bindAgent(actor, session.user.id, params.clientId))`. `asMember` must hand the handler the user id too: give its callback a second argument `{ userId }`.
- `agentActor` in `worker.ts`: `agentMember(claims.sub, clientId)`; null → "disconnected" (the 401 that asks the client to connect again). The actor's `workspaceId` is the bound member's.

**Run**: the core suite, contract tests, typecheck, then `bun scripts/mcp-smoke.ts` with the Worker running. The smoke script signs in and connects through the real consent endpoints; if it posts the consent itself, it must now bind first: add the call to the script.

**Commit**

Message: `Bind each agent connection to one workspace`

---

### Task 13: Choose the workspace when allowing an agent

**Files:**
- Modify: `apps/web/src/pages/Consent.tsx`, `apps/web/src/pages/SettingsAgents.tsx` / `ConnectAgent.tsx` (wording only)

- The consent page loads `me`. With one workspace it says "in <name>" under the heading. With several it shows a `<select>` "Workspace", preselected to `lastWorkspace()` when the person is in it, else the first. With none, it sends them to `/new?next=<this address>` (and `/new` honours `next`).
- "Allow" first calls the bind endpoint for the chosen workspace (`call(..., { workspace })`), then posts the consent as today. If binding fails, show the error and do not post the consent.
- The line under the buttons becomes "It works in <name> only. You can disconnect it any time in Settings → Agents."
- Where the app explains connecting an agent, add one sentence: an agent works in one workspace; to use it in another, connect it again there.

**Run**: `pnpm typecheck`.

**Commit**

Message: `Choose the workspace an agent works in when allowing it`

---

### Task 14: Browser check and docs

Needs Postgres, the Worker, the web dev server, `DEMO_SIGN_IN=true` and `TRUST_UNVERIFIED_EMAILS=true`.

1. Sign in as the demo user at `/`: lands in `/main` (or `/demo` on a fresh database); documents, a spec, comments, the inbox and Settings all work; every link stays under the workspace.
2. Account menu → Create workspace → "Second": lands on `/second`, empty dashboard, no documents, team shows only you as admin.
3. Switch back and forth from the menu; the documents list differs; the console stays free of errors.
4. In `/second`, open `/second/specs/<a slug from main>`: not found. Paste an old address `/specs/<slug>`: it redirects into the last workspace.
5. Open a workspace you are not in (`/nope`): the "not in a workspace at this address" page.
6. Settings → Workspace: rename as admin; the menu shows the new name; the address stays.
7. Sign out, create a new account with an email nobody invited: you land on `/new`. Invite that email to `main` from the demo account first, sign up again with it: `main` appears without any further step.
8. Connect an agent (`claude mcp add --transport http specline http://localhost:1337/mcp`, or `bun scripts/mcp-smoke.ts`): the consent page names or asks the workspace; the agent appears under Settings → Agents in that workspace only, and a spec it creates appears there only.
9. At 375px: the menu with several workspaces fits.

Then update `README.md`: "Run it locally" (the demo user's workspace, `member:add` now takes the workspace's slug, `TRUST_UNVERIFIED_EMAILS`), "Connect an agent" (it works in one workspace, chosen when you allow it), and the Layout table if a path's description changed.

Run every suite and typecheck one last time.

**Commit**

Message: `Describe workspaces in the README`

---

## Not in this plan

- Projects inside a workspace. `documents.workspace_id` leaves room for a `project_id`.
- Deleting a workspace, leaving the last workspace cleanly, transferring a spec between workspaces.
- Changing a workspace's address.
- Invitation emails and invite links: an admin still adds an email, and the person signs up with it.
- Email verification for email-and-password accounts (Google sign-in is the planned route).
- Per-workspace settings such as the number of approvals a spec needs.
- Billing, limits on how many workspaces an account may create.
