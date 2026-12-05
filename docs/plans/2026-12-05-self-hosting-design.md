# Self-hosting: one portable server, one Docker image

Specline runs anywhere as a single Docker image: self-hosted now, and later our hosted version runs the same image. Cloudflare Workers is no longer a target.

## Decisions

- **One Node server, no Workers build.** The API is already a plain fetch handler; only the Worker wrapper and Hyperdrive were Cloudflare-specific. One runtime to test.
- **Node 24 LTS, bundled with esbuild.** Most compatible with `pg`, better-auth and the MCP SDK, and what self-hosters and their scanners expect. A build step is needed anyway: the sources use TS features Node cannot strip (parameter properties).

## Architecture

- `apps/api/src/app.ts`: the routes from today's `worker.ts` (HttpApi groups, `/api/auth`, `/mcp`, `/.well-known`, `/files`), runtime-neutral, exporting the fetch handler.
- `apps/api/src/server.ts`: the only entry point. Node HTTP listener on `PORT` (default 3000) via `@effect/platform-node`, serves `apps/web/dist` with SPA fallback, migrates, then listens.
- **Database:** one `pg.Pool` from `DATABASE_URL`. Requests borrow a connection instead of opening a client each (`withConnection` / `withStreamingConnection`). `packages/core/src/db` gains a pool-backed layer; tests keep the single-client layer.
- **Removed:** Alchemy, `alchemy.run.ts`, `database.ts`, Hyperdrive, `@cloudflare/workers-types`, `.alchemy/`.
- **Config, env only:** `DATABASE_URL`, `BASE_URL`, `BETTER_AUTH_SECRET`, `PORT`. `DEMO_SIGN_IN` and `TRUST_UNVERIFIED_EMAILS` unchanged. The server refuses to start when a required value is missing or the secret is under 32 characters.
- **Dev:** `pnpm dev` runs `tsx watch` on `server.ts` plus the existing `vite build --watch`, on 1337 as today, so portless and `.claude/launch.json` keep working.

## Image

`Dockerfile` at the repo root, multi-stage:

1. Build: `node:24-slim` with pnpm. Install, `vite build` the web app, esbuild `main.ts` into `apps/api/dist/main.mjs` with `pg` external.
2. Runtime: `node:24-slim`, non-root `node` user. Only `main.mjs`, `web/`, `migrations/` and a `node_modules` holding `pg`. About 300 MB on disk, 92 MB compressed; the base image is most of it. A smaller base (alpine, distroless) is the lever if size matters.
3. `EXPOSE 3000`, `HEALTHCHECK` on `/healthz`, entrypoint `node main.mjs`.

## Startup, health, shutdown

- **Migrations on start**, inside a Postgres session advisory lock (so `DATABASE_URL` must be a direct connection, not a transaction-mode pooler), from `MIGRATIONS_DIR` (defaults to the path in the image). Several replicas can start together; one migrates, the rest wait. A failed migration logs and exits non-zero.
- **Downgrade guard:** if the database has migrations this build does not know, the server refuses to start and says which version the database needs. Running an older image against a newer schema fails loudly instead of corrupting data.
- `GET /healthz`: 200 when listening and `select 1` succeeds, otherwise 503.
- **SIGTERM:** stop accepting, let in-flight requests (including MCP streams) finish for up to 10 s, drain the pool, exit.

## Updates

**For self-hosters:**

1. Back up: `docker compose exec postgres pg_dump …` (documented as one command).
2. Change the image tag in `docker-compose.yml`, or keep `latest`, and run `docker compose pull && docker compose up -d`.
3. The new container migrates and starts serving. Nothing else to run.

- **Tags:** `:X.Y.Z` (exact), `:X.Y` and `:X` (follow patches or minors), `:latest`. The docs recommend pinning `:X` so a major version is never applied by accident.
- **Skipping versions is safe.** Migrations are ordered and each applies once, so jumping from 1.2 to 1.9 runs everything between.
- **No downgrades.** Migrations are forward only. To roll back, restore the backup and run the old tag; the downgrade guard enforces this.
- **Majors** are the only releases that may need a manual step. Their release notes say so at the top. (Printing the note on first start waits for the first major that needs it.)
- **First release** must be v1.0.0 or later, since 0.x gets no `:X` tag; pre-releases get only their own tag. The GHCR package is made public once, after the first publish.
- **Release notes** are GitHub Releases, generated from the changelog when a `v*` tag is pushed.

**Rule for us: migrations are expand-then-contract.** A release may only add schema the previous release can ignore (new tables, nullable or defaulted columns). Dropping or renaming happens a release later, once no running version reads it. This lets an old and a new container overlap during a rolling update (ours, or a self-hoster on Kubernetes) with no downtime. It does not make redeploying the previous image a rollback: once the new one has migrated, the downgrade guard (kept strict) stops the previous image from starting. Rollback is restoring the backup taken before the update.

**Our hosted version** deploys the same image on merge to `main`, rolling, behind the health check.

**Not now:** an in-app "new version available" notice (an opt-out check against GitHub Releases) and auto-update. Self-hosters who want auto-update can use Watchtower or their orchestrator.

## Self-hosting files

- `deploy/docker-compose.yml`: the published image plus `postgres:18` with a volume; the app waits for Postgres to be healthy.
- `deploy/.env.example`: the four required values.
- `docs/self-hosting.md`: install, update, backup and restore, TLS behind Caddy.
- The root `docker-compose.yml` stays as the dev database.

## Release

GitHub Actions builds multi-arch (amd64, arm64) on `v*` tags and pushes `ghcr.io/<owner>/specline` with the tags above. Every PR builds the image without pushing.

## Testing

- Core tests unchanged.
- Server integration test: start `server.ts` against a fresh test database; check `/healthz`, SPA fallback, sign-up and sign-in, one API call.
- Migration test: two migrators at once, one applies; and the downgrade guard refuses an unknown migration.
- CI: build the image, start it with Postgres via compose, run the same smoke test.

## Out of scope

SMTP, sign-up controls, SSO, Helm chart, update notice. Each gets its own design.
