# Self-hosting Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Specline runs anywhere as one Docker image: a Node server that migrates its database on start and serves the API, MCP, auth and the web app. Cloudflare Workers and Alchemy are removed.

**Architecture:** `worker.ts` splits into a runtime-neutral `app.ts` (the routes, built once with a pool-backed database) and `main.ts`/`server.ts` (config, migrations, static files, Node listener). Core gains a pooled database and a migrator that takes a Postgres advisory lock and refuses a schema newer than the build. esbuild bundles the server; a multi-stage Dockerfile ships it with the web build and migrations.

**Tech stack:** Node 24, Effect 4.1.6 (`effect/http`, `@effect/platform-node` 4.1.6), pg 8.23.1, drizzle-orm 0.45.4, esbuild 0.28.2, tsx 4.23.15, vitest 5.1.2, Docker, GitHub Actions.

**Design:** `docs/plans/2026-12-05-self-hosting-design.md`.

---

## Before you start

- **Other agents work in this checkout.** `apps/api/src/worker.ts`, `mcp.ts` and others have uncommitted changes that are not yours (feedback, document fields). Run `but status`. Do not start Task 4 until nothing in `apps/api/src/worker.ts` belongs to another branch; ask the user if it does. Never commit hunks you did not write.
- Work on one GitButler branch, `self-hosting`. Each commit step below is `but diff` to find your hunk ids, then `but commit -b self-hosting -m "<message>" <ids…>`. Use the GitButler skill for syntax. Do not push.
- Postgres must be running for tests: `pnpm db:up`.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

### Task 1: Pooled database in core

A drizzle database over a `pg.Pool` borrows a connection per query and holds one for a transaction. With it the server builds auth and the app once instead of per request.

**Files:**
- Modify: `packages/core/src/db/index.ts`
- Create: `packages/core/src/db/pool.test.ts`

**Step 1: Write the failing test**

```ts
// packages/core/src/db/pool.test.ts
import * as Effect from "effect/Effect";
import { eq } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { testDatabase } from "../test/db.ts";
import { Db, fromPool, query, schema, transaction } from "./index.ts";

const { url } = await testDatabase();
const pool = new Pool({ connectionString: url, max: 2 });
afterAll(() => pool.end());
const run = <A, E>(effect: Effect.Effect<A, E, Db>) => Effect.runPromiseExit(Effect.provideService(effect, Db, fromPool(pool)));

describe("fromPool", () => {
  it("rolls a failed transaction back", async () => {
    await run(
      transaction(
        Effect.gen(function* () {
          yield* query((db) => db.insert(schema.workspaces).values({ slug: "pool-rollback", name: "Rollback" }));
          return yield* Effect.fail("nope");
        }),
      ),
    );
    const rows = await pool.query("select 1 from workspaces where slug = 'pool-rollback'");
    expect(rows.rowCount).toBe(0);
  });

  it("serves more concurrent queries than it has connections", async () => {
    const many = Array.from({ length: 20 }, () => run(query((db) => db.select().from(schema.workspaces).where(eq(schema.workspaces.slug, "none")))));
    const exits = await Promise.all(many);
    expect(exits.every((exit) => exit._tag === "Success")).toBe(true);
  });
});
```

**Step 2: Run it to see it fail**

Run: `pnpm --filter @specline/core exec vitest run src/db/pool.test.ts`
Expected: FAIL, `fromPool` is not exported.

**Step 3: Implement**

In `packages/core/src/db/index.ts`, import `Pool` next to `Client` and add below `layer`:

```ts
/**
 * A database over a pool, for a long-running server: each query borrows a connection and a
 * transaction holds one until it ends. Build it once and share it.
 */
export const fromPool = (pool: Pool): Database => drizzle(pool, { schema }) as Database;
```

Update the `layer` doc comment: it is now for tests and scripts (one connection for the scope), not the Worker.

**Step 4: Run it to see it pass**

Run: `pnpm --filter @specline/core exec vitest run src/db/pool.test.ts`
Expected: 2 passed.

**Step 5: Commit** — `Add a pool-backed database for the server`

---

### Task 2: Migrator with a lock and a downgrade guard

**Files:**
- Modify: `packages/core/src/db/migrate.ts`
- Modify: `packages/core/src/test/db.ts`
- Modify: `packages/core/package.json` (exports)
- Create: `packages/core/src/db/migrate.test.ts`

**Step 1: Split the test helper**

In `packages/core/src/test/db.ts`, extract the "create a fresh database and drop it after the file" part into `emptyDatabase(): Promise<string>` (returns its URL). `testDatabase()` calls it, then `migrateDatabase(url)`, and is otherwise unchanged. Export both.

**Step 2: Write the failing tests**

```ts
// packages/core/src/db/migrate.test.ts
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "pg";
import { describe, expect, it } from "vitest";
import { emptyDatabase } from "../test/db.ts";
import { MIGRATIONS, SchemaAhead, migrateDatabase } from "./migrate.ts";

const journal = JSON.parse(await readFile(join(MIGRATIONS, "meta/_journal.json"), "utf8")) as { entries: { when: number }[] };

const withClient = async <A>(url: string, use: (client: Client) => Promise<A>) => {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await use(client);
  } finally {
    await client.end();
  }
};

describe("migrateDatabase", () => {
  it("applies each migration once when several servers start together", async () => {
    const url = await emptyDatabase();
    await Promise.all([migrateDatabase(url), migrateDatabase(url), migrateDatabase(url)]);
    const { rows } = await withClient(url, (c) => c.query("select count(*)::int as n from drizzle.__drizzle_migrations"));
    expect(rows[0].n).toBe(journal.entries.length);
  });

  it("refuses a database migrated by a newer build", async () => {
    const url = await emptyDatabase();
    await migrateDatabase(url);
    const newest = Math.max(...journal.entries.map((e) => e.when));
    await withClient(url, (c) => c.query("insert into drizzle.__drizzle_migrations (hash, created_at) values ('from-the-future', $1)", [newest + 1]));
    await expect(migrateDatabase(url)).rejects.toBeInstanceOf(SchemaAhead);
  });
});
```

**Step 3: Run them to see them fail**

Run: `pnpm --filter @specline/core exec vitest run src/db/migrate.test.ts`
Expected: FAIL. `SchemaAhead` is not exported; without a lock the concurrent run errors (for example `relation ... already exists` or a duplicate key).

**Step 4: Implement**

Replace the body of `packages/core/src/db/migrate.ts` (keep the `import.meta.url` CLI block at the end, passing `process.env.MIGRATIONS_DIR ?? MIGRATIONS`):

```ts
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

export const MIGRATIONS = fileURLToPath(new URL("../../migrations", import.meta.url));

/** Any fixed number: the advisory lock only specline's migrator takes. */
const MIGRATION_LOCK = 7_316_411;

/** The database was migrated by a newer specline than this one. */
export class SchemaAhead extends Error {}

/**
 * Brings the database up to this build's migrations. Several servers may start at once: they queue
 * on an advisory lock and only the first one has anything to apply. Refuses a database that a newer
 * build has migrated, since this build would not know its schema.
 */
export async function migrateDatabase(connectionString: string, folder = MIGRATIONS) {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK]);
    await refuseNewerSchema(client, folder);
    await migrate(drizzle(client), { migrationsFolder: folder });
  } finally {
    // Ending the session releases the lock.
    await client.end();
  }
}

async function refuseNewerSchema(client: Client, folder: string) {
  const journal = JSON.parse(await readFile(join(folder, "meta/_journal.json"), "utf8")) as { entries: { when: number; tag: string }[] };
  const known = journal.entries.at(-1);
  const { rows } = await client.query<{ latest: string | null }>(
    "select case when to_regclass('drizzle.__drizzle_migrations') is null then null else (select max(created_at)::text from drizzle.__drizzle_migrations) end as latest",
  );
  const latest = rows[0]?.latest ? Number(rows[0].latest) : null;
  if (known && latest !== null && latest > known.when) {
    throw new SchemaAhead(
      `The database was migrated by a newer specline (a migration from ${new Date(latest).toISOString()}). ` +
        `This build knows migrations up to ${known.tag}. Run that newer version, or restore the backup taken before the upgrade.`,
    );
  }
}
```

Note for reviewers: the `to_regclass` subquery is evaluated lazily inside `case`, so a fresh database without the table does not error. If Postgres plans it eagerly and errors, split into two queries (check `to_regclass` first).

Add `"./migrate": "./src/db/migrate.ts"` and `"./test": "./src/test/db.ts"` to `exports` in `packages/core/package.json`.

**Step 5: Run them to see them pass, then the whole core suite**

Run: `pnpm --filter @specline/core exec vitest run src/db/migrate.test.ts` → 2 passed.
Run: `pnpm --filter @specline/core test` → all pass.

**Step 6: Commit** — `Migrate under an advisory lock; refuse a newer schema`

---

### Task 3: Server config from the environment

One function reads and checks every setting, so a bad install fails at start with every problem listed.

**Files:**
- Create: `apps/api/src/config.ts`
- Create: `apps/api/src/config.test.ts`

**Step 1: Write the failing test**

```ts
// apps/api/src/config.test.ts
import { describe, expect, it } from "vitest";
import { ConfigProblems, readConfig } from "./config.ts";

const defaults = { webDir: "/web", migrationsDir: "/migrations" };
const secret = "x".repeat(32);
const valid = { DATABASE_URL: "postgres://a@b/c", BASE_URL: "https://specs.example.com", BETTER_AUTH_SECRET: secret };

describe("readConfig", () => {
  it("reads a minimal install", () => {
    expect(readConfig(valid, defaults)).toMatchObject({
      port: 3000,
      databaseUrl: valid.DATABASE_URL,
      webDir: "/web",
      migrationsDir: "/migrations",
      demoSignIn: false,
      auth: { baseURL: "https://specs.example.com", secret, trustUnverifiedEmails: false },
    });
  });

  it("lists every problem at once", () => {
    expect(() => readConfig({ BETTER_AUTH_SECRET: "short", PORT: "nope" }, defaults)).toThrow(ConfigProblems);
    try {
      readConfig({ BETTER_AUTH_SECRET: "short", PORT: "nope" }, defaults);
    } catch (error) {
      expect((error as ConfigProblems).problems).toEqual([
        "DATABASE_URL is required.",
        "BASE_URL is required, e.g. https://specs.example.com.",
        "BETTER_AUTH_SECRET must be at least 32 characters. Generate one with: openssl rand -base64 32",
        "PORT must be a port number.",
      ]);
    }
  });

  it("prefers the portless address and honours directory overrides", () => {
    const config = readConfig({ ...valid, PORTLESS_URL: "https://specline.localhost", WEB_DIR: "/w", MIGRATIONS_DIR: "/m", PORT: "1337" }, defaults);
    expect(config).toMatchObject({ port: 1337, webDir: "/w", migrationsDir: "/m", auth: { baseURL: "https://specline.localhost" } });
  });

  it("trusts unverified emails only on localhost", () => {
    expect(readConfig({ ...valid, TRUST_UNVERIFIED_EMAILS: "true" }, defaults).auth.trustUnverifiedEmails).toBe(false);
    expect(readConfig({ ...valid, BASE_URL: "http://localhost:1337", TRUST_UNVERIFIED_EMAILS: "true" }, defaults).auth.trustUnverifiedEmails).toBe(true);
  });
});
```

**Step 2: Run it to see it fail**

Run: `pnpm --filter @specline/api exec vitest run src/config.test.ts`
Expected: FAIL, module not found.

**Step 3: Implement**

```ts
// apps/api/src/config.ts
import type { AuthSettings } from "./auth.ts";
import { trustUnverifiedEmails } from "./origins.ts";

export interface ServerConfig {
  port: number;
  databaseUrl: string;
  /** The built web app, served with a fallback to index.html. */
  webDir: string;
  migrationsDir: string;
  /** One-click sign-in as a demo member. Local and demo installs only. */
  demoSignIn: boolean;
  auth: AuthSettings;
}

export class ConfigProblems extends Error {
  constructor(readonly problems: string[]) {
    super(`specline cannot start:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  }
}

const flag = (value: string | undefined) => value === "true" || value === "1";

/** Reads the server's settings from the environment. Every problem is reported at once. */
export const readConfig = (env: Record<string, string | undefined>, defaults: { webDir: string; migrationsDir: string }): ServerConfig => {
  const problems: string[] = [];
  const databaseUrl = env.DATABASE_URL ?? "";
  if (!databaseUrl) problems.push("DATABASE_URL is required.");
  // Under portless (`pnpm dev:named`) the address it serves wins over BASE_URL.
  const baseURL = env.PORTLESS_URL || env.BASE_URL || "";
  if (!baseURL) problems.push("BASE_URL is required, e.g. https://specs.example.com.");
  const secret = env.BETTER_AUTH_SECRET ?? "";
  if (secret.length < 32) problems.push("BETTER_AUTH_SECRET must be at least 32 characters. Generate one with: openssl rand -base64 32");
  const port = env.PORT ? Number(env.PORT) : 3000;
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push("PORT must be a port number.");
  if (problems.length) throw new ConfigProblems(problems);
  return {
    port,
    databaseUrl,
    webDir: env.WEB_DIR || defaults.webDir,
    migrationsDir: env.MIGRATIONS_DIR || defaults.migrationsDir,
    demoSignIn: flag(env.DEMO_SIGN_IN),
    auth: { baseURL, secret, trustUnverifiedEmails: trustUnverifiedEmails(flag(env.TRUST_UNVERIFIED_EMAILS), baseURL) },
  };
};
```

Check `trustUnverifiedEmails` in `origins.ts` has the `(enabled, baseURL)` signature used here; it does today.

**Step 4: Run it to see it pass**

Run: `pnpm --filter @specline/api exec vitest run src/config.test.ts` → 4 passed.

**Step 5: Commit** — `Read server config from the environment`

---

### Task 4: Move the routes into a runtime-neutral app

Pure refactor of `worker.ts` into `app.ts`. No behaviour changes except one shared database and `/healthz`.

**Files:**
- Create: `apps/api/src/app.ts`
- Modify: `apps/api/src/auth.ts` (doc comment only)
- `worker.ts` stays until Task 6 so the old dev loop keeps working; it will be deleted there.

**Step 1: Create `app.ts`**

Export:

```ts
export interface AppDeps {
  db: Database;
  settings: AuthSettings;
  demoSignIn: boolean;
}

/** Every route specline serves except static files: the typed API, auth, MCP, files, health. */
export const appRoutes = ({ db, settings, demoSignIn }: AppDeps) => { … return Layer }
```

Move from `worker.ts`, in order: `DEMO_MEMBER`, `demoPassword`, `revisionParam`, `agentActor`, and the whole body of the second `Effect.gen` (`asUser` through the `web` layer). Then change:

1. **One auth, one database.** At the top of `appRoutes`: `const auth = makeAuth(db, settings);`. Replace every `makeAuth(db, settings)` inside handlers with `auth`.
2. **`asUser`:** drop `databaseUrl` and `dbLayer(url)`. Read the session with `auth.api.getSession(...)` and end with `.pipe(Effect.provideService(Db, db))`.
3. **Plain web handlers:** `webRoute(method, path, handle: (request: Request) => Promise<Response>)` becomes `HttpRouter.add(method, path, HttpEffect.fromWebHandler(handle))`. Remove the `url` parameter from `authHandler`, `registerHandler`, `demoHandler`, `fileHandler` and the `/.well-known` and `/mcp` lambdas. Replace `withConnection(url, async (db) => …)` and `withStreamingConnection(url, async (db) => …)` with the body run directly against the shared `db`. Delete `withConnection`, `withStreamingConnection`, `HttpPlatformStub`, the `Client` import, `drizzle` import and `dbLayer` import.
4. **Health:**
   ```ts
   const health = HttpRouter.add(
     "GET",
     "/healthz",
     Effect.tryPromise(() => db.execute(sql`select 1`)).pipe(
       Effect.as(HttpServerResponse.text("ok")),
       Effect.orElseSucceed(() => HttpServerResponse.text("database unreachable", { status: 503 })),
     ),
   );
   ```
   (`sql` from `drizzle-orm`, `HttpServerResponse` from `effect/http/HttpServerResponse`.)
5. **Return** `HttpApiBuilder.layer(Api).pipe(Layer.provide([documents, comments, settingsGroup, notificationsGroup, workspacesGroup, feedbackGroup]), Layer.merge(web), Layer.merge(health))`. No `HttpPlatformStub`, no `toHttpEffect`: the server provides the platform and turns the router into a handler.

If `mcp.ts` or any test imports from `./worker.ts` (for example `DEMO_MEMBER`), point it at `./app.ts`.

In `auth.ts`, update the `makeAuth` comment: it is built once per server; the Workers note goes.

**Step 2: Typecheck**

Run: `pnpm --filter @specline/api typecheck`
Expected: errors only in `worker.ts` if any; `app.ts` clean. Fix `app.ts` until clean. (Task 5 proves the behaviour.)

**Step 3: Commit** — `Move the API routes into a runtime-neutral app`

---

### Task 5: The Node server, with an end-to-end test

**Files:**
- Create: `apps/api/src/server.ts`, `apps/api/src/main.ts`, `apps/api/src/server.test.ts`
- Modify: `apps/api/package.json`, `apps/api/tsconfig.json`

**Step 1: Dependencies**

In `apps/api/package.json`: add `"@effect/platform-node": "4.1.6"` to dependencies and `"tsx": "4.23.15"`, `"esbuild": "0.28.2"`, `"@types/node": "22.20.7"` to devDependencies. In `apps/api/tsconfig.json`, replace `"types": ["@cloudflare/workers-types"]` with `"types": ["node"]`. Run `pnpm install`.

**Step 2: Write the failing test**

```ts
// apps/api/src/server.test.ts
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import { MIGRATIONS } from "@specline/core/migrate";
import { emptyDatabase } from "@specline/core/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { serverLayer } from "./server.ts";

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });

let base = "";
let fiber: Fiber.Fiber<unknown, unknown>;

beforeAll(async () => {
  const webDir = await mkdtemp(join(tmpdir(), "specline-web-"));
  await writeFile(join(webDir, "index.html"), "<!doctype html><title>specline</title>");
  const port = await freePort();
  base = `http://localhost:${port}`;
  const config = {
    port,
    databaseUrl: await emptyDatabase(),
    webDir,
    migrationsDir: MIGRATIONS,
    demoSignIn: false,
    auth: { baseURL: base, secret: "s".repeat(32), trustUnverifiedEmails: false },
  };
  fiber = Effect.runFork(Layer.launch(serverLayer(config)));
  for (let i = 0; i < 100; i++) {
    const ok = await fetch(`${base}/healthz`).then((r) => r.ok, () => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not become healthy");
});

afterAll(() => Effect.runPromise(Fiber.interrupt(fiber)));

describe("server", () => {
  it("is healthy once migrated", async () => {
    expect(await fetch(`${base}/healthz`).then((r) => r.text())).toBe("ok");
  });

  it("serves the web app for client-side routes", async () => {
    const response = await fetch(`${base}/acme/specs/123`);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("<title>specline</title>");
  });

  it("does not answer unknown API paths with the web app", async () => {
    expect((await fetch(`${base}/api/nope`)).status).toBe(404);
  });

  it("signs a person up and knows them afterwards", async () => {
    const signUp = await fetch(`${base}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ email: "ada@example.com", password: "correct horse battery", name: "Ada" }),
    });
    expect(signUp.status).toBe(200);
    const cookie = signUp.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const me = await fetch(`${base}/api/me`, { headers: { cookie } });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ name: "Ada", email: "ada@example.com", workspaces: [] });
  });

  it("reports demo sign-in as off", async () => {
    expect(await fetch(`${base}/api/demo`).then((r) => r.json())).toEqual({ enabled: false });
  });
});
```

Add `"test": "vitest run"` (drop `--passWithNoTests`) in `apps/api/package.json`.

**Step 3: Run it to see it fail**

Run: `pnpm --filter @specline/api exec vitest run src/server.test.ts`
Expected: FAIL, `./server.ts` not found.

**Step 4: Implement `server.ts`**

```ts
// apps/api/src/server.ts
import { createServer } from "node:http";
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { fromPool } from "@specline/core/db";
import { migrateDatabase } from "@specline/core/migrate";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpStaticServer from "effect/http/HttpStaticServer";
import { Pool } from "pg";
import { appRoutes } from "./app.ts";
import type { ServerConfig } from "./config.ts";

/**
 * specline as a server: migrate, then serve the app and the built web client on one port. On
 * shutdown, requests in flight (MCP streams too) get up to ten seconds, then the pool closes.
 */
export const serverLayer = (config: ServerConfig) =>
  Layer.unwrap(
    Effect.gen(function* () {
      yield* Effect.tryPromise(() => migrateDatabase(config.databaseUrl, config.migrationsDir));
      const pool = yield* Effect.acquireRelease(
        Effect.sync(() => new Pool({ connectionString: config.databaseUrl })),
        (pool) => Effect.promise(() => pool.end()),
      );
      const routes = appRoutes({ db: fromPool(pool), settings: config.auth, demoSignIn: config.demoSignIn });
      const web = HttpStaticServer.layer({ root: config.webDir, spa: true });
      return HttpRouter.serve(Layer.mergeAll(routes, web)).pipe(
        Layer.provide(NodeHttpServer.layer(createServer, { port: config.port, gracefulShutdownTimeout: "10 seconds" })),
      );
    }),
  );
```

Check against the installed typings before guessing: `Layer.unwrap` must accept a scoped effect (if not, use the scoped variant `effect/Layer` exports); `NodeHttpServer.Options` field names (`gracefulShutdownTimeout`) in `node_modules/@effect/platform-node/dist/NodeHttpServer.d.ts`; `HttpStaticServer.layer` options in `node_modules/effect/dist/http/HttpStaticServer.d.ts`. If the SPA fallback swallows `/api/nope` (test 3), give the static layer a route that skips `/api/*`, `/mcp`, `/files/*`, `/.well-known/*` and `/healthz`, or add a `"*" /api/*` 404 route.

**Step 5: Implement `main.ts`**

```ts
// apps/api/src/main.ts
import { fileURLToPath } from "node:url";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { MIGRATIONS } from "@specline/core/migrate";
import * as Layer from "effect/Layer";
import { ConfigProblems, readConfig } from "./config.ts";
import { serverLayer } from "./server.ts";

// Defaults fit a checkout; the image sets WEB_DIR and MIGRATIONS_DIR.
const defaults = { webDir: fileURLToPath(new URL("../../web/dist", import.meta.url)), migrationsDir: MIGRATIONS };

try {
  const config = readConfig(process.env, defaults);
  console.log(`specline ${process.env.SPECLINE_VERSION ?? "dev"} listening on :${config.port}, serving ${config.auth.baseURL}`);
  NodeRuntime.runMain(Layer.launch(serverLayer(config)));
} catch (error) {
  if (!(error instanceof ConfigProblems)) throw error;
  console.error(error.message);
  process.exit(1);
}
```

`NodeRuntime.runMain` handles SIGTERM/SIGINT by interrupting, which closes the server gracefully and runs the pool finalizer.

**Step 6: Run the test to see it pass**

Run: `pnpm --filter @specline/api exec vitest run src/server.test.ts` → 5 passed. Then `pnpm --filter @specline/api test` and `pnpm --filter @specline/api typecheck` (ignore `worker.ts`, deleted next).

**Step 7: Commit** — `Serve specline from a Node server`

---

### Task 6: Remove Cloudflare and Alchemy; new dev loop

**Files:**
- Delete: `apps/api/src/worker.ts`, `apps/api/src/database.ts`, `alchemy.run.ts`, `.alchemy/` (local state, ignored), `.claude/launch.json` entry `worker-named` (replace, see below)
- Modify: root `package.json`, `apps/api/package.json`, `.env.example`, `.gitignore`, `apps/web/vite.config.ts`, `.claude/launch.json`, `README.md`

**Step 1: Delete and drop dependencies**

- Delete the files above (`.alchemy/` with `rm -rf`, it is not tracked).
- `apps/api/package.json`: remove `@alchemy.run/cloudflare`, `alchemy`, `@cloudflare/workers-types`. Add scripts: `"dev": "tsx watch --env-file=../../.env src/main.ts"`, `"build": "node build.mjs"`, `"start": "node dist/main.mjs"`.
- Root `package.json`: remove `alchemy`, `@alchemy.run/cloudflare`, `@effect/platform-bun`, `@effect/platform-node` (now in `apps/api`). Scripts:
  - `"dev": "turbo run dev --filter=@specline/web --filter=@specline/api"`
  - `"dev:named": "portless specline pnpm dev"` (keep `portless` devDependency; check its CLI accepts a command this way, as today's script does)
  - `"start": "pnpm --filter @specline/api start"`
- `.gitignore`: remove `.alchemy/` and `.wrangler/`.
- `pnpm install`.

**Step 2: Env and tooling**

- `.env.example`: add `DATABASE_URL=postgres://specline:specline@localhost:5434/specline` and `PORT=1337` above `BASE_URL`; keep the rest.
- `apps/web/vite.config.ts`: rename `WORKER`/`toWorker` to `SERVER`/`toServer`, and say "the server" in the comments.
- `.claude/launch.json`: `worker` → name `server`, `pnpm dev` on 1337 (unchanged command). Replace `worker-named` with `server-named` running `pnpm dev:named` on 4685 with `autoPort: false`, or keep the current portless args with `pnpm dev` as the command.

**Step 3: README**

Rewrite "Run it locally": needs Docker, pnpm 10, Node 24 (no Bun). Steps: `pnpm install`, `cp .env.example .env` and set the secret, `pnpm db:up`, `pnpm dev` (migrations run on start; the separate `db:migrate` step is gone). Keep the demo-user and named-address paragraphs, updated. Add a line pointing to `docs/self-hosting.md`. Remove "no cloud account is needed yet" wording that refers to Cloudflare.

**Step 4: Verify the dev loop**

Run: `pnpm typecheck && pnpm test && pnpm lint` → all pass.
Start the `server` launch config with preview_start, open http://localhost:1337, click **Continue as demo user**, and check the dashboard loads and a spec opens. Check `curl -s localhost:1337/healthz` prints `ok`.

**Step 5: Commit** — `Drop Cloudflare Workers and Alchemy; run specline as a Node server`

---

### Task 7: Bundle the server

**Files:**
- Create: `apps/api/build.mjs`

**Step 1: Implement**

```js
// apps/api/build.mjs
// Bundles the server into one file. pg stays outside: it is installed next to the bundle in the image.
import { build } from "esbuild";

await build({
  entryPoints: ["src/main.ts"],
  outfile: "dist/main.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  sourcemap: true,
  external: ["pg", "pg-native"],
  // Some dependencies are CommonJS and call require().
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
```

**Step 2: Verify the bundle runs on its own**

Run:
```bash
pnpm --filter @specline/web build && pnpm --filter @specline/api build
```
```bash
cd apps/api && WEB_DIR=../web/dist MIGRATIONS_DIR=../../packages/core/migrations node --env-file=../../.env --enable-source-maps dist/main.mjs
```
Expected: the "listening" line, `curl localhost:1337/healthz` prints `ok`. Stop it with Ctrl-C; it exits within a second.

**Step 3: Commit** — `Bundle the server with esbuild`

---

### Task 8: Dockerfile

**Files:**
- Create: `Dockerfile`, `.dockerignore`

**Step 1: `.dockerignore`**

```
**/node_modules
**/dist
**/.turbo
.git
.env
.env.*
.playwright-mcp
design
wireframes
spikes
```

**Step 2: `Dockerfile`**

```dockerfile
# syntax=docker/dockerfile:1

FROM node:24-slim AS build
WORKDIR /src
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contract/package.json packages/contract/
COPY packages/core/package.json packages/core/
COPY packages/markdown/package.json packages/markdown/
COPY packages/ui/package.json packages/ui/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @specline/web build && pnpm --filter @specline/api build

FROM node:24-slim
ARG VERSION=dev
ENV NODE_ENV=production \
    PORT=3000 \
    WEB_DIR=/app/web \
    MIGRATIONS_DIR=/app/migrations \
    SPECLINE_VERSION=$VERSION
WORKDIR /app
RUN npm install --no-save --omit=dev pg@8.23.1 && npm cache clean --force
COPY --from=build /src/apps/api/dist/ ./
COPY --from=build /src/apps/web/dist/ ./web/
COPY --from=build /src/packages/core/migrations/ ./migrations/
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s \
  CMD node -e "fetch('http://localhost:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--enable-source-maps", "main.mjs"]
```

If a new workspace package is added later, it needs a `COPY …/package.json` line here; say so in a comment above the block.

**Step 3: Build and run it**

```bash
docker build -t specline:local --build-arg VERSION=0.0.0-local .
```
```bash
docker run --rm -p 3000:3000 -e DATABASE_URL=postgres://specline:specline@host.docker.internal:5434/specline -e BASE_URL=http://localhost:3000 -e BETTER_AUTH_SECRET=$(openssl rand -base64 32) specline:local
```
Expected: `specline 0.0.0-local listening on :3000`; http://localhost:3000 loads the sign-in page; `docker image ls specline:local` is about 150 MB or less. `docker stop` exits cleanly within 10 s.

**Step 4: Commit** — `Ship specline as a Docker image`

---

### Task 9: Self-hosting files and docs

**Files:**
- Create: `deploy/docker-compose.yml`, `deploy/.env.example`, `docs/self-hosting.md`, `scripts/smoke.sh`

**Step 1: `deploy/docker-compose.yml`**

```yaml
# specline and its database. Copy .env.example to .env next to this file, fill it in, then:
#   docker compose up -d
services:
  specline:
    image: ${SPECLINE_IMAGE:-ghcr.io/marekhoryna/specline:1}
    restart: unless-stopped
    env_file: .env
    environment:
      DATABASE_URL: postgres://specline:${POSTGRES_PASSWORD}@postgres:5432/specline
    ports:
      - "${SPECLINE_PORT:-3000}:3000"
    depends_on:
      postgres:
        condition: service_healthy

  postgres:
    image: postgres:18
    restart: unless-stopped
    environment:
      POSTGRES_USER: specline
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: specline
    volumes:
      - postgres:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U specline"]
      interval: 2s
      timeout: 3s
      retries: 30

volumes:
  postgres:
```

**Step 2: `deploy/.env.example`**

```
# The address people open specline at. Sign-in cookies and agent (MCP) URLs are built from it,
# so it must be the public https address, not localhost, once others use it.
BASE_URL=https://specs.example.com
# openssl rand -base64 32
BETTER_AUTH_SECRET=
# openssl rand -base64 24
POSTGRES_PASSWORD=
```

**Step 3: `scripts/smoke.sh`** (used by CI and by hand)

```bash
#!/usr/bin/env bash
# Checks a running specline at $1 (default http://localhost:3000): healthy, serves the web app,
# signs a person up and knows them.
set -euo pipefail
base="${1:-http://localhost:3000}"
for _ in $(seq 60); do curl -fs "$base/healthz" >/dev/null && break; sleep 1; done
curl -fs "$base/healthz" | grep -q ok
curl -fs "$base/some/client/route" | grep -qi "<!doctype html>"
jar="$(mktemp)"
curl -fs -c "$jar" -H "content-type: application/json" -H "origin: $base" \
  -d '{"email":"smoke@example.com","password":"correct horse battery","name":"Smoke"}' \
  "$base/api/auth/sign-up/email" >/dev/null
curl -fs -b "$jar" "$base/api/me" | grep -q smoke@example.com
echo "smoke ok: $base"
```

`chmod +x scripts/smoke.sh`.

**Step 4: Verify the compose install with the local image**

```bash
cd deploy && cp .env.example .env
```
Fill `.env`: `BASE_URL=http://localhost:3000`, generated secret and password. Then:
```bash
SPECLINE_IMAGE=specline:local docker compose up -d
```
```bash
../scripts/smoke.sh
```
Expected: `smoke ok`. Then `docker compose down -v` and delete `deploy/.env`.

**Step 5: `docs/self-hosting.md`**

Sections, short and command-first:
1. **Requirements:** a machine with Docker; 1 GB RAM is enough.
2. **Install:** download `deploy/docker-compose.yml` and `deploy/.env.example`, fill `.env`, `docker compose up -d`, open `BASE_URL`, sign up. Note anyone who can reach it can sign up today; sign-up controls come later.
3. **HTTPS:** a Caddy example (`specs.example.com { reverse_proxy localhost:3000 }`) and the reminder that `BASE_URL` must match.
4. **Updating:** back up, `docker compose pull && docker compose up -d`; migrations run on start. Tags `:X.Y.Z`, `:X.Y`, `:X`, `:latest`; pin `:X`. Skipping versions is fine. Read release notes before a major.
5. **Backup and restore:** `docker compose exec postgres pg_dump -U specline specline > specline-$(date +%F).sql` and the matching `psql` restore into a fresh volume.
6. **Rolling back:** restore the backup taken before the update and run the previous tag. Starting an older version on a newer database is refused with a message saying so.
7. **Configuration reference:** every env var (`BASE_URL`, `BETTER_AUTH_SECRET`, `DATABASE_URL`, `PORT`, `DEMO_SIGN_IN`), one line each. Using an external Postgres: drop the `postgres` service and set `DATABASE_URL`.

**Step 6: Commit** — `Add a compose install, smoke test and self-hosting guide`

---

### Task 10: Build and publish the image in CI

**Files:**
- Create: `.github/workflows/image.yml`

**Step 1: Workflow**

```yaml
name: image

on:
  pull_request:
  push:
    branches: [main]
    tags: ["v*"]

permissions:
  contents: read
  packages: write

jobs:
  image:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: docker/setup-qemu-action@v3
      - uses: docker/setup-buildx-action@v3

      - name: Build for the smoke test
        uses: docker/build-push-action@v6
        with:
          context: .
          load: true
          tags: specline:ci
          build-args: VERSION=${{ github.ref_name }}
          cache-from: type=gha
          cache-to: type=gha,mode=max

      - name: Smoke test with compose
        working-directory: deploy
        run: |
          printf 'BASE_URL=http://localhost:3000\nBETTER_AUTH_SECRET=%s\nPOSTGRES_PASSWORD=%s\n' "$(openssl rand -base64 32)" "$(openssl rand -hex 16)" > .env
          SPECLINE_IMAGE=specline:ci docker compose up -d
          ../scripts/smoke.sh || (docker compose logs; exit 1)
          docker compose down -v

      - name: Tags
        if: startsWith(github.ref, 'refs/tags/v')
        id: meta
        uses: docker/metadata-action@v5
        with:
          images: ghcr.io/${{ github.repository }}
          tags: |
            type=semver,pattern={{version}}
            type=semver,pattern={{major}}.{{minor}}
            type=semver,pattern={{major}}
            type=raw,value=latest

      - name: Log in to GHCR
        if: startsWith(github.ref, 'refs/tags/v')
        uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - name: Publish (amd64 + arm64)
        if: startsWith(github.ref, 'refs/tags/v')
        uses: docker/build-push-action@v6
        with:
          context: .
          platforms: linux/amd64,linux/arm64
          push: true
          tags: ${{ steps.meta.outputs.tags }}
          build-args: VERSION=${{ github.ref_name }}
          cache-from: type=gha
```

Release notes: when tagging, create the GitHub Release with `gh release create vX.Y.Z --generate-notes` (documented in `docs/self-hosting.md` under a short "Releasing" note for maintainers, or in `CONTRIBUTING.md` if one exists by then). The design's "print the major-version note on first start" waits for the first major release.

**Step 2: Validate locally**

Run: `docker run --rm -v "$PWD":/repo -w /repo rhysd/actionlint:latest` (or `actionlint` if installed).
Expected: no errors. The workflow itself runs on the first PR; the user decides when to push.

**Step 3: Commit** — `Build, smoke-test and publish the image in CI`

---

### Task 11: Final check

1. `pnpm typecheck && pnpm test && pnpm lint` all pass.
2. `docker build` plus the compose smoke test from Task 9 pass.
3. `rg -i "alchemy|hyperdrive|wrangler|cloudflare|workers-types" --glob '!docs/plans/**' --glob '!pnpm-lock.yaml'` finds nothing left over in code, config or README.
4. Update the design doc where the build differs (for example the deferred major-version note).
5. Use superpowers:requesting-code-review on the branch, then superpowers:finishing-a-development-branch. Do not push or open a PR unless the user asks.
