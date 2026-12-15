# specline
GitHub/Linear for product specifications and research

Proof of concept. Agents write specs over MCP, people read and approve them in the web app. It runs as one Node server with Postgres; to run your own, see `docs/self-hosting.md`.

## Run it locally

Needs Docker, pnpm 10 and Node 22.18 or newer (the image uses Node 24).

```bash
pnpm install
```

```bash
cp .env.example .env
```

Put a random value in `BETTER_AUTH_SECRET` (`openssl rand -base64 32`). Then start Postgres:

```bash
pnpm db:up
```

```bash
pnpm dev
```

It builds the web app, starts the server and keeps both up to date as you edit: the web app is rebuilt and the server restarted on every change. The server creates and updates the tables when it starts. On the first run the page may answer 404 for a moment, until the first web build finishes.

Open http://localhost:1337 and click **Continue as demo user**. It lands in the demo user's workspace, at `/demo` on a new database. The workspace starts empty; the dashboard walks you through connecting your agent. The demo button shows only while `DEMO_SIGN_IN=true` is in `.env`; never turn that on for a real workspace.

To use a named address instead of a port, start it with `pnpm dev:named` in place of `pnpm dev`:

```bash
pnpm dev:named
```

It runs the same server behind [portless](https://github.com/vercel-labs/portless) (installed with `pnpm install`) at https://specline.localhost, and that address replaces `BASE_URL` for the run. The first time, portless asks for your password once to trust its local certificate and listen on port 443; nothing else to set up, since any `*.localhost` name points at this machine. Agents then connect to `https://specline.localhost/mcp`, and `node scripts/mcp-smoke.ts https://specline.localhost` runs the smoke test against it.

Anyone can create an account on the sign-in page and then create a workspace of their own; one account can be in several workspaces and switches between them from the account menu. Each workspace has its own address (`/acme/...`), people, specs, files and agents, and nothing is shared between workspaces. An account signs in with email and password; other sign-in methods come later.

To add someone to an existing workspace, an admin invites their email in **Settings → Team**, or from the command line with the workspace's address first:

```bash
pnpm --filter @specline/core member:add demo someone@example.com "Their Name" member
```

They are in the workspace once they create an account with that email and follow the link in the confirmation email. Locally there is no SMTP, so the server writes each email, with its link, to its log. `TRUST_UNVERIFIED_EMAILS=true` in `.env` links invites without confirming; it works only on localhost.

To work on the web app with hot reload, keep `pnpm dev` running and start `pnpm --filter @specline/web dev:vite`, then open http://localhost:5173; it sends API, auth, MCP and file requests to the server.

## Connect an agent

The dashboard walks you through it until your first agent connects; afterwards it is under **Settings → Agents → Connect another agent**, which has the command for each agent with your address filled in. Claude Code and Codex:

```bash
claude mcp add --transport http --scope user specline http://localhost:1337/mcp && claude mcp login specline
codex mcp add specline --url http://localhost:1337/mcp && codex mcp login specline
```

- Gemini CLI: `gemini mcp add --transport http --scope user specline http://localhost:1337/mcp`, then `/mcp auth specline` in Gemini CLI.
- VS Code (Copilot): `code --add-mcp '{"name":"specline","type":"http","url":"http://localhost:1337/mcp"}'`.
- opencode: `opencode mcp add specline --url http://localhost:1337/mcp --global && opencode mcp auth specline`.
- Amp: `amp mcp add specline http://localhost:1337/mcp`.
- Cursor: add `"specline": { "url": "http://localhost:1337/mcp" }` under `mcpServers` in `~/.cursor/mcp.json`.

The commands and their sources live in `apps/web/src/agents.ts`. The first time an agent signs in it opens the sign-in page, then asks you to allow it and, if you are in several workspaces, which one it works in. An agent works in one workspace; to use it in another, connect it again there. It acts as you, marked "via agent", and cannot approve, request changes or delete. It can ask for a review of your own specs (of any spec, if you are an admin). Withdrawing a review, rejecting and reopening are done by people, from the status pill on the spec page. Then ask it, for example: "Use specline to write a spec for <your idea>. Follow its guide, and ask me to review it."

What agents are told lives in `packages/contract/src/guide.ts`: a short version is sent as the MCP server's instructions, and the full guide (workflow, file format, how to write each part, an example) comes from the `get_guide` tool. Claude Code also gets a `/mcp__specline__write_spec` command.

`node scripts/mcp-smoke.ts` runs the whole flow from a script as the demo user and calls every tool. It leaves an "Account nicknames" spec behind.

## What a spec can contain

A spec is Markdown in three parts. Design has the tabs Summary, Behaviour, Decisions, Requirements and Use Cases; Implementation has Architecture, Data, Behaviour, Edge Cases and Security; Instructions is one document for the agent that builds it. On top of GitHub-flavoured Markdown, specline draws diagrams (steps, concept, system, sequence and data templates, marked with `:::new`, `:::changed`, `:::separate` and `:::unchanged`), cards, before-and-after rows, question and decision cards, grouped tables as tabs, screen viewers, callouts and status labels.

Every element, with the Markdown that makes it, is listed once in `packages/contract/src/elements.ts`. The agent guide (`packages/contract/src/guide.ts`, read through `get_guide` and in Settings → Agents) is built from it, and the unlinked page `/_components` draws each one.

## Changing the database

Edit `packages/core/src/db/schema.ts`, then generate the migration:

```bash
pnpm --filter @specline/core db:generate
```

Migrations are expand-then-contract. A release may only add what the previous release can ignore: new tables, nullable or defaulted columns. Dropping or renaming waits a release, until no running version reads it. Old and new containers then overlap safely during an update.

## Deployments

This repo only ships the image. Every push to `main` publishes `ghcr.io/getspecline/app:main` (and `:sha-<commit>`); a `vX.Y.Z` tag publishes release tags (`.github/workflows/image.yml`).

The demo at https://demo.getspecline.app runs `:main`. It is deployed from [getspecline/demo](https://github.com/getspecline/demo), an Alchemy stack: a Fly.io Machine in `fra`, a Neon Postgres database and the `demo` DNS record on Cloudflare. Its deploy workflow runs every 30 minutes and only replaces the Machine when `:main` moved, so a merge to `main` reaches the demo within about half an hour. To ship sooner, wait for the `image` workflow here to finish, then run the demo's workflow by hand:

```bash
gh workflow run deploy.yml -R getspecline/demo
```

Changes to the demo's infrastructure, secrets or configuration go to that repo; its README lists them.

## Layout

| Path | What |
| --- | --- |
| `apps/api` | The server: typed JSON API (Effect), Better Auth, MCP endpoint, the built web app |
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
