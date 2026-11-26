# specline: technical plan

Date: 2026-11-26. Status: first draft for discussion. Builds on the [design note](2026-11-25-specline-design.md).

## Decided

| Area | Choice |
| --- | --- |
| Base | Same as the bank sandbox: pnpm + Turbo monorepo, TypeScript, React + Vite + TanStack Router and Query, vitest, oxlint |
| Hosting | Cloudflare Workers |
| Database | Postgres on Neon |
| Sign-in | Google |
| Auth | Better Auth for both people and agents (decided 2026-11-26) |
| Database access | Drizzle for queries and migrations, through Cloudflare Hyperdrive (confirmed 2026-11-26) |
| MCP server | `createMcpHandler` from the official MCP SDK v2 (`@modelcontextprotocol/server`), stateless (confirmed 2026-11-26; see below) |
| Infrastructure | Defined as code with Alchemy (alchemy.run), its current Effect-based API |
| Effect | Used where it pays off (see below). Effect Schema replaces zod. |
| HTTP | Effect's HTTP API module instead of Hono (decided 2026-11-26), provided the first spike shows it works in the Worker. Hono mounted inside the Worker is the fallback. |

## What building the local proof of concept changed (2026-11-26)

- **MCP handler:** the official MCP SDK v2 has its own web-standard `createMcpHandler`, and Better Auth's `requireMcpAuth` wraps it directly. Cloudflare's `agents` package is not needed.
- **Tool inputs:** defined with Effect Schema through `Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(...))`. No Zod.
- **Alchemy:** its CLI needs Node 22.22.3 or newer; it runs under Bun. `alchemy dev` runs everything locally with no cloud calls when state is `Alchemy.localState()`.
- **Database on Workers:** one `pg` connection per request. MCP answers with a stream and runs the tool while writing it, so that connection stays open until the response body ends.
- **Agent registration:** Better Auth treats a client without `application_type` as a web client and refuses plain-http loopback redirects. The Worker marks clients whose redirects are all loopback as native (RFC 8252).
- **Local sign-in:** email and password through Better Auth, limited to emails in `members`. Google is added when deploying.
- **Not built yet:** Neon, Google, deployment, CI, templates, comments, settings screens, Mermaid.

## Where Effect is used

| Layer | Effect? | How |
| --- | --- | --- |
| `packages/contract` | Yes | Effect Schema for every input and output, shared by API, MCP tools and web |
| `packages/core` | Yes | Product rules as Effects with typed errors; database and actor provided as services |
| `packages/markdown` | Lightly | Schema for frontmatter; parsing stays remark |
| `alchemy.run.ts` | Yes | Alchemy's current API |
| Database | Yes, Drizzle kept | Effect's Postgres layer for connection and transactions; Drizzle for queries and migrations |
| HTTP routes | Yes | Effect's HTTP API module: endpoints declared with the contract schemas, a thin handler per endpoint that runs a `core` Effect, and a typed client derived for the web app |
| Web app | At the edge only | The derived API client and shared schemas, called from TanStack Query. React components stay plain, with no Effect runtime in them. |

## Details of decided choices

| Area | Detail | Why |
| --- | --- | --- |
| Database access | Drizzle ORM with `pg` (or Effect's Postgres layer, see spike 0.3), connected through Cloudflare Hyperdrive | Neon's Workers guide recommends Hyperdrive with a native Postgres driver. Drizzle gives typed queries and migrations. |
| MCP server | `createMcpHandler` from Cloudflare's Agents SDK, Streamable HTTP, stateless | Cloudflare's current recommendation. No Durable Object needed because every tool call reads and writes Postgres. |
| Auth setup | Better Auth with Google as the only sign-in method, its Drizzle adapter on our Postgres, and its MCP plugin (`@better-auth/mcp`) as the OAuth server for agents | One library for people and agents, and less security-sensitive code of our own. On Workers the auth instance is created per request (no pooled client at module scope), and the MCP plugin needs the JWT plugin and a custom fetch transport for client metadata. Workers KV is not used: Better Auth's guide rules it out as storage. |

## Leaning yes, not final

Marek is fine with these for now; Markdown in particular may change.

| Area | Proposal | Why |
| --- | --- | --- |
| Invitations | Only emails already in `members` may sign in; anyone else is refused at the Google callback | Single workspace, no public sign-up. |
| Markdown | `unified` (remark) on the server to split and index; `react-markdown` with a sanitising allowlist on the client; Mermaid loaded on demand | Runs on Workers. Raw HTML in a spec is allowed but cleaned. |
| Templates | Stored as text in Postgres; a document renders inside a sandboxed iframe with the template's HTML and CSS, scripts off | A template can style a spec freely without being able to break or script the app. |
| Search | Postgres full-text search over section text | Enough for one workspace. No extra service. |

## Architecture

One Worker serves everything from one origin:

```
Browser (React app) ──┐
                      ├──▶ Cloudflare Worker (Effect)
MCP client (agent) ───┘      ├── /            static web app (Workers assets)
                             ├── /api/*       JSON API, cookie session
                             ├── /api/auth/*  Better Auth: Google sign-in, sessions, OAuth server for MCP clients
                             └── /mcp         MCP tools, bearer token
                                    │
                                    ▼
                           core (plain TypeScript)
                                    │
                             Hyperdrive ──▶ Neon Postgres
```

The rule that keeps this simple: the API routes and the MCP tools are both thin. Each one checks who is calling, validates input with the shared Effect schemas, and calls a function in `core`. All product rules (who may approve, what a status change does, what an agent may not do) live in `core` once.

Every `core` function takes an **actor**: `{ memberId, role, viaAgent, clientName }`. The API builds it from the Better Auth session; the MCP handler builds it from the OAuth token Better Auth issued. `viaAgent` is what records "Ilse, via agent" and what blocks approve, reject and delete.

## Repository layout

```
apps/
  api/        the Worker: HTTP API, Better Auth, MCP handler
  web/        React app built by Vite, served by the Worker as static assets
packages/
  contract/   Effect schemas and types shared by api, web and MCP tools
  core/       product rules as Effects, database queries (Drizzle); no HTTP in here
  markdown/   parse a spec file into frontmatter, parts and sections; build it back
alchemy.run.ts  infrastructure: Neon, Hyperdrive, the Worker and its bindings
design/       static mockups (current)
docs/plans/   design note and this plan
```

## Infrastructure

Everything that exists in Cloudflare and Neon is declared in `alchemy.run.ts` at the repository root. Nothing is created by hand in a dashboard, and there is no hand-written `wrangler` config.

| Resource | Purpose |
| --- | --- |
| Neon project and branch | The Postgres database. Alchemy's Neon provider creates it and exposes the connection string. |
| Hyperdrive connection | Pooled path from the Worker to Neon, built from that connection string. |
| Worker | The API, with the built web app as static assets and the bindings above. |
| Secrets | Google client ID and secret, Better Auth secret. Read from the environment, never committed. |

- **Stages.** Each stage is a full, separate copy with its own state: `dev_<you>` for `alchemy dev`, `pr-<number>` for a preview per pull request (deployed on open, destroyed on close), and one production stage.
- **Local development.** `alchemy dev` runs the Worker locally with hot reload against real cloud resources for that stage, so local and deployed behave the same.
- **CI.** GitHub Actions runs `alchemy deploy --stage ... --yes` with a Cloudflare API token and a Neon API key stored as repository secrets.
- **Migrations.** Drizzle migrations run as a step after deploy, against the stage's database.

Alchemy has two generations of its API. We use the current one (`@alchemy.run/cloudflare`, built on Effect), not the older one documented under `v1.alchemy.run`.

## Data model

| Table | Holds | Key columns |
| --- | --- | --- |
| `members` | People in the workspace | email, name, role (admin, member), invited_at, joined_at, user_id (the Better Auth user, set on first sign-in) |
| Better Auth tables | Users, sessions, Google accounts, OAuth clients, consents and tokens | Generated by Better Auth's CLI into the Drizzle schema; we do not write to them directly |
| `agent_clients` | A view over Better Auth's OAuth clients and consents, for the Agents settings screen | member, client name, connected_at, last_used_at |
| `templates` | Uploaded templates | name, kind (spec, research), html, declared sections, is_default |
| `documents` | The spec or research itself | type, title, summary, owner_id, status, template_id, parent_id, approved_revision_id, latest_revision_id |
| `links` | Typed links across the tree | from_id, to_id, kind (depends_on, references, informed_by, supersedes) |
| `revisions` | Every save | document_id, number, author_id, via_agent, client name, source Markdown, state (draft, proposed, approved, changes_requested, rejected) |
| `sections` | A revision split into sections | revision_id, part (readable, handoff), key, title, position, Markdown, search vector |
| `reviews` | One per reviewer per revision | revision_id, reviewer_id, decision (pending, approved, changes_requested, rejected), reason |
| `comments` | Threads anchored to a section | document_id, revision_id, section key, parent_id, author_id, via_agent, body, resolved_at |
| `events` | Audit trail and the "last change" column | document_id, actor, via_agent, kind, at |

Notes:

- A revision keeps the original Markdown file as written. `sections` is derived from it on save and can be rebuilt.
- The tree is `documents.parent_id`. Reading a subtree uses a recursive query; the whole workspace fits in one query at this size.
- "Agent writing Behaviour" on the lists comes from a short-lived `events` row that an agent writes when it starts work, not from a live connection.

## Spec file format

One Markdown file per revision, as in the design note, with one addition for the two parts:

```markdown
---
title: Transfer approvals
type: spec
template: frontyr-feature-spec
parent: transfers
links:
  depends_on: [roles-and-permissions]
---

# Overview
...
# Behaviour
...

<!-- agent-handoff -->

# Data
...
# Acceptance checks
```

Top-level headings above the marker are readable sections; those below it are agent handoff sections. A file without the marker has no handoff.

## Rules that live in `core`

- **Status.** Draft → In Progress → In Review → Approved or Rejected. Only a person moves a document out of In Review.
- **Revisions.** A draft is edited freely. Once a document is approved, a new save becomes a proposed revision; the approved one stays live until the proposal is approved.
- **Review.** Covers the readable part. A revision is approved when the required number of reviewers have approved and nobody has rejected. A change that touches only the handoff still creates a revision, but does not need review.
- **Agents.** May search, read, create, submit revisions, set parent and links, move Draft to In Review, and reply to comments. May not approve, reject or delete.

The last line of the review rule (handoff-only changes skip review) is my reading of "readable only" and needs your yes.

## MCP tools

| Tool | Does |
| --- | --- |
| `search_documents` | Full-text search with type and status filters |
| `get_document` | Latest approved revision by default; can ask for the latest draft, one part, or one section |
| `get_tree` | The tree, or the subtree under a document |
| `list_templates`, `get_template` | Template names and their declared sections |
| `create_document` | New draft from a Markdown file |
| `submit_revision` | New revision of an existing document |
| `set_parent`, `set_links` | Change structure |
| `request_review` | Move Draft or In Progress to In Review, naming reviewers |
| `list_comments`, `reply_to_comment` | Read and answer review threads |
| `report_progress` | "Writing Behaviour", shown on the dashboard |

## Proof of concept

Goal: prove the loop that makes the product worth building. An agent writes a spec over MCP, a person reads it in the app and approves it, and a second agent reads the approved handoff.

In:

1. Monorepo, `alchemy.run.ts` creating Neon, Hyperdrive and the Worker, Drizzle migrations, deploy with `alchemy deploy`.
2. Google sign-in through Better Auth, members seeded by hand.
3. Documents, revisions, sections; the Markdown parser with tests.
4. Web app: Dashboard, Specs list (tree, by status, recent), Spec page with Readable and Agent handoff, using the current design CSS.
5. MCP server with OAuth: `search_documents`, `get_document`, `get_tree`, `create_document`, `submit_revision`, `request_review`.
6. Review at its smallest: approve or request changes on a revision, no comment threads.

Out until after the POC: templates beyond one built-in default, comment threads, typed links UI, canvas, settings screens, invitations, compare revisions, search UI.

Order: 1 → 3 → 5 (so an agent can write real specs early) → 2 → 4 → 6.

## Risks to check first

- **Hyperdrive with Drizzle and `pg` on Workers.** Expected to work; step 1 proves it before anything is built on top. The fallback is Neon's serverless driver.
- **OAuth for MCP clients.** The part with the most moving pieces: Better Auth's MCP plugin on Workers (per-request instance, JWT plugin, custom transport for client metadata), the consent screen, and Cloudflare's MCP handler accepting its tokens. Test it against Claude Code and one other client before building more tools. The fallback is Cloudflare's `@cloudflare/workers-oauth-provider` with Google behind it, plus a KV namespace for its grants.
- **Worker limits.** Parsing a very large spec with remark costs CPU time. Set a size limit on a revision (proposal: 500 KB) and measure.
- **Template HTML.** Rendered in a sandboxed iframe with scripts off from day one, so no later migration.

- **Effect at the edges.** Two things to prove in step 1: MCP tool inputs defined with Effect Schema (through JSON Schema or Standard Schema), and Effect's Postgres layer on Workers through Hyperdrive.
- **Alchemy.** Younger than Wrangler or Terraform, with an API in transition. Step 1 also proves that one `alchemy deploy` creates the database, Hyperdrive and the Worker, and that the Worker reads its bindings with types. The fallback is a plain `wrangler` config.

## Open questions

1. Do handoff-only changes skip review, as written above?
2. Who may upload templates: admins only, or any member?
3. How many reviewers must approve by default: one or two?
4. Should the POC run on a real domain with Google sign-in from the start, or locally with a fake sign-in until step 2?
