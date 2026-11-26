# specline
GitHub/Linear for product specifications and research

Proof of concept. Agents write specs over MCP, people read and approve them in the web app. Everything runs locally; no cloud account is needed yet.

## Run it locally

Needs Docker, pnpm 10 and Bun 1.3 (Alchemy's CLI runs under Bun; it refuses Node 22.21).

```bash
pnpm install
```

```bash
cp .env.example .env
```

Put a random value in `BETTER_AUTH_SECRET` (`openssl rand -base64 32`). Then start Postgres, create the tables and add sample data:

```bash
pnpm db:up
```

```bash
pnpm --filter @specline/core db:migrate
```

```bash
pnpm --filter @specline/core seed
```

Build the web app, then start the Worker:

```bash
pnpm --filter @specline/web build
```

```bash
pnpm dev
```

Open http://localhost:1337 and click **Continue as demo user**: it signs you in as Demo User, an admin who has a spec waiting for review. The button shows only while `DEMO_SIGN_IN=true` is in `.env`; never turn that on for a real workspace.

Or create an account with one of the seeded emails: `ilse@frontyr.example`, `tomas@frontyr.example` or `noor@frontyr.example`. Other emails are refused. Locally you sign in with email and password; Google replaces that when specline is deployed.

After changing the web app, rebuild it and restart `pnpm dev`: the Worker reads the built files when it starts.

## Connect an agent

The MCP endpoint is http://localhost:1337/mcp. With Claude Code:

```bash
claude mcp add --transport http specline http://localhost:1337/mcp
```

The client opens the specline sign-in page (the demo button works there too), then asks you to allow it. It acts as you, marked "via agent", and cannot approve, request changes or delete.

`bun scripts/mcp-smoke.ts` runs the same flow from a script and calls every tool.

## Layout

| Path | What |
| --- | --- |
| `alchemy.run.ts` | Infrastructure: the Worker and a Hyperdrive connection (local Postgres for now) |
| `apps/api` | The Worker: typed JSON API (Effect), Better Auth, MCP endpoint |
| `apps/web` | React app: dashboard, specs, spec page with review, sign-in, consent |
| `packages/contract` | Effect schemas, errors and the HTTP API definition shared by API and web |
| `packages/core` | Product rules and database (Drizzle, Postgres), with tests against real Postgres |
| `packages/markdown` | Splits a spec file into readable and agent handoff sections |
| `design/` | Static mockups |
| `docs/plans/` | Design note, technical plan, implementation plan |
| `spikes/` | Throwaway experiments; `spikes/FINDINGS.md` records what they proved |

```bash
pnpm typecheck && pnpm test && pnpm lint
```
