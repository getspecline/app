# Spike findings

Date: 2026-11-26. Everything below ran locally; nothing was deployed and no cloud account was used.

## Versions that work together

`effect` 4.1.6, `alchemy` + `@alchemy.run/cloudflare` + `@alchemy.run/neon` 2.0.0-beta.87, `@effect/platform-bun` and `@effect/platform-node` 4.1.6 (Alchemy's CLI needs both), `pg` 8.23.1, TypeScript 7.0.2 with `allowImportingTsExtensions`.

## Running Alchemy

- The CLI refuses Node 22.21.1 (needs 22.22.3, 24.11.1 or newer). It runs under Bun 1.3: `bun node_modules/alchemy/bin/cli.js dev`.
- `alchemy dev` creates Cloudflare resources with local providers ("create (local)") and runs the Worker in a local workerd. No cloud calls.
- Use `state: Alchemy.localState()`. `Cloudflare.state()` deploys a state-store Worker to the Cloudflare account.
- Neon (`@alchemy.run/neon`) reads `NEON_API_KEY`. `Neon.Branch` exposes `origin`, which plugs straight into `Cloudflare.Hyperdrive.Connection({ origin })`. Left out until we deploy.

## Spike 0.1, local part: pass

`Cloudflare.Hyperdrive.Connection("Database", { origin, dev })`: the `dev` origin points at Docker Postgres (port 5434); `origin` is a placeholder until Neon exists. Inside the Worker: `const hd = yield* Cloudflare.Hyperdrive.Connect(Database)`, then `Redacted.value(yield* hd.connectionString)`, with `.pipe(Effect.provide(Cloudflare.Hyperdrive.ConnectBinding))` on the Worker's init effect.

## Spike 0.2: pass, no Hono

The Worker's `fetch` is an Effect HTTP API turned into an HTTP effect, copied from Alchemy's own state-store Worker (`@alchemy.run/cloudflare/src/StateStore/Api.ts`):

```ts
fetch: HttpApiBuilder.layer(Api).pipe(
  Layer.provide(groupHandlers),
  Layer.merge(HttpRouter.add("GET", "/raw/*", HttpEffect.fromWebHandler(webHandler))),
  Layer.provide([Etag.layer, HttpPlatformStub, Path.layer]),
  HttpRouter.toHttpEffect,
)
```

- Modules: `effect/http-api/*` (HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiBuilder) and `effect/http/*`.
- `HttpPlatform` must be stubbed (Workers have no file system).
- `HttpEffect.fromWebHandler((request) => Promise<Response>)` mounts a plain web handler beside the typed API. This is how Better Auth and the MCP handler plug in.
- Endpoint: `HttpApiEndpoint.post("echo", "/api/echo", { payload, success })`. A payload that fails the schema returns 400 (with an empty body by default).

## Spike 0.3: partly done

A per-request `pg` `Client` through the Hyperdrive binding works inside workerd: connect, query, end with `Effect.acquireUseRelease`. Drizzle on top of it is next. `@effect/sql-drizzle` is still on Effect 3 (0.51.0), so the plan's fallback applies: Drizzle wrapped in a small Effect service of our own.

## Not done

0.4 (MCP with Effect Schema inputs) and 0.5 (Better Auth) need no cloud accounts and are built directly in the app. Google sign-in waits; locally Better Auth uses email and password.
