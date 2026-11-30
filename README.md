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

Put a random value in `BETTER_AUTH_SECRET` (`openssl rand -base64 32`). Then start Postgres and create the tables:

```bash
pnpm db:up
```

```bash
pnpm --filter @specline/core db:migrate
```

Build the web app, then start the Worker:

```bash
pnpm --filter @specline/web build
```

```bash
pnpm dev
```

Open http://localhost:1337 and click **Continue as demo user**. The workspace starts empty; the dashboard walks you through connecting your agent. The demo button shows only while `DEMO_SIGN_IN=true` is in `.env`; never turn that on for a real workspace.

To let a real person in, invite their email; they then create an account on the sign-in page. Locally that is email and password; Google replaces it when specline is deployed.

```bash
pnpm --filter @specline/core member:add someone@example.com "Their Name" member
```

After changing the web app, rebuild it and restart `pnpm dev`: the Worker reads the built files when it starts. To work on it with hot reload instead, keep `pnpm dev` running and start `pnpm --filter @specline/web dev:vite`, then open http://localhost:5173; it sends API, auth, MCP and file requests to the Worker.

## Connect an agent

The dashboard walks you through it until your first agent connects; afterwards it is under **Settings → Agents → Connect another agent**. With Claude Code:

```bash
claude mcp add --transport http specline http://localhost:1337/mcp
```

The first time it uses specline it opens the sign-in page, then asks you to allow it. It acts as you, marked "via agent", and cannot approve, request changes or delete. It can ask for a review of your own specs (of any spec, if you are an admin). Withdrawing a review, rejecting and reopening are done by people, from the status pill on the spec page. Then ask it, for example: "Use specline to write a spec for <your idea>. Follow its guide, and ask me to review it."

What agents are told lives in `packages/contract/src/guide.ts`: a short version is sent as the MCP server's instructions, and the full guide (workflow, file format, how to write each part, an example) comes from the `get_guide` tool. Claude Code also gets a `/mcp__specline__write_spec` command.

`bun scripts/mcp-smoke.ts` runs the whole flow from a script as the demo user and calls every tool. It leaves an "Account nicknames" spec behind.

## What a spec can contain

A spec is Markdown in three parts. Design has the tabs Summary, Behaviour, Decisions, Requirements and Use Cases; Implementation has Architecture, Data, Behaviour, Edge Cases and Security; Instructions is one document for the agent that builds it. On top of GitHub-flavoured Markdown, specline draws diagrams (steps, concept, system, sequence and data templates, marked with `:::new`, `:::changed`, `:::separate` and `:::unchanged`), cards, before-and-after rows, question and decision cards, grouped tables as tabs, screen viewers, callouts and status labels.

Every element, with the Markdown that makes it, is listed once in `packages/contract/src/elements.ts`. The agent guide (`packages/contract/src/guide.ts`, read through `get_guide` and in Settings → Agents) is built from it, and the unlinked page `/_components` draws each one.

## Layout

| Path | What |
| --- | --- |
| `alchemy.run.ts` | Infrastructure: the Worker and a Hyperdrive connection (local Postgres for now) |
| `apps/api` | The Worker: typed JSON API (Effect), Better Auth, MCP endpoint |
| `apps/web` | React app: routes, pages and data fetching for the dashboard (with connecting an agent), specs, spec page with review, settings (team and agents), sign-in, consent |
| `packages/contract` | Effect schemas, errors and the HTTP API definition shared by API and web |
| `packages/core` | Product rules and database (Drizzle, Postgres), with tests against real Postgres |
| `packages/markdown` | Splits a spec file into its Design, Implementation and Instructions sections |
| `packages/ui` | The design and its components: tokens and styles, app shell and primitives, the spec renderer (Markdown, diagrams) and spec page parts |
| `design/spec-v2/` | The static mockup of the spec page the design follows |
| `docs/plans/` | Design note, technical plan, implementation plan |
| `spikes/` | Throwaway experiments; `spikes/FINDINGS.md` records what they proved |

```bash
pnpm typecheck && pnpm test && pnpm lint
```
