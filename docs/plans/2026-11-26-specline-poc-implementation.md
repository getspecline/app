# specline proof of concept: implementation plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** An agent writes a spec over MCP, a person reads it in the web app and approves it, and a second agent reads the approved agent handoff.

**Architecture:** One Cloudflare Worker serves the web app, a JSON API and an MCP endpoint. Routes and MCP tools are thin; every product rule lives in `packages/core` as Effects that take an actor and a database service. Infrastructure is declared in `alchemy.run.ts`.

**Tech stack:** TypeScript, pnpm + Turbo, Effect 4 (Schema, services, typed errors), Alchemy (`alchemy`, `@alchemy.run/cloudflare`), Cloudflare Workers + Hyperdrive, Neon Postgres, Drizzle, Better Auth (`better-auth`, `@better-auth/mcp`), `agents/mcp/server` + `@modelcontextprotocol/server`, React + Vite + TanStack Router and Query, remark, vitest, oxlint.

**Read first:** [design note](2026-11-25-specline-design.md), [technical plan](2026-11-26-specline-technical-plan.md), mockups in `design/`.

**How complete this plan is.** Phase 0 is spikes, because five library combinations are unproven and I could not confirm their exact APIs from the docs. Phases after it give files, test cases and commands. Full code is given only where it does not depend on a spike (the Markdown parser). Where a task says "API confirmed in spike 0.x", write the code from what that spike proved, not from memory.

**Conventions for every task**

- Test first: write the failing test, run it and see it fail, write the least code that passes, run it again.
- Commit after each task with GitButler on one branch: `but commit -b poc -m "<message>"`. Do not push.
- Run before every commit: `pnpm typecheck && pnpm test && pnpm lint`.

---

## Phase 0: spikes

Throwaway code in `spikes/<name>/`. Each spike has one question, a pass check, and a fallback. Time box: half a day each. Write the answer into `spikes/FINDINGS.md` (what worked, the exact imports and versions, the minimal snippet). Later phases copy from that file.

### Spike 0.1: Alchemy creates the whole stack

**Question:** Does one `alchemy deploy --stage spike` create a Neon project, a Hyperdrive connection to it, and a Worker bound to it?

**Known from the docs:**

```ts
// alchemy.run.ts
import * as Alchemy from "alchemy";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";

export default Alchemy.Stack(
  "specline",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* () {
    // yield* resources here
  }),
);
```

`Neon.Project("db", { region, pgVersion })` exposes `connectionUri`. `Cloudflare.Hyperdrive.Connection("pg", { origin: { scheme: "postgres", host, port, database, user, password } })`. The Worker is `Cloudflare.Worker("Worker", { main: import.meta.url }, Effect.gen(...))` returning `{ fetch }`.

**Not known:** the Neon provider's import path, how Neon's provider is added to `providers`, how static assets are attached to a Worker.

**Pass:** `curl https://<worker>/health` returns the result of `select 1` read through Hyperdrive. `alchemy destroy --stage spike` removes everything.

**Fallback:** the older API at `v1.alchemy.run` (`alchemy/cloudflare`), which has documented `Worker`, `KVNamespace`, `Assets` and typed `bindings`.

### Spike 0.2: the HTTP shell inside an Effect Worker

**Question:** Alchemy's Worker entry is an Effect, and its `fetch` returns Effect's `HttpServerResponse`. What serves our routes?

Try both, in this order, in the Worker from 0.1:

1. **Effect's own HTTP API module.** Define two endpoints (`GET /api/health`, `POST /api/echo` with an Effect Schema body) and derive a typed client for the browser.
2. **Hono mounted inside (fallback).** Get the raw web `Request` in the Effect `fetch`, call `app.fetch(request, env, ctx)`, return its `Response`.

**Pass:** both endpoints answer on the deployed Worker; a bad body returns a 400 with the schema error.

**Decided (2026-11-26):** if 1 works, there is no Hono; the Worker is Effect anyway, and the derived client replaces hand-written fetch calls in the web app. Only try 2 if 1 fails, and tell Marek before building on it.

### Spike 0.3: Postgres through Hyperdrive with Effect and Drizzle

**Question:** Can a request open a Postgres connection through the Hyperdrive binding, run a Drizzle query inside an Effect transaction, and close cleanly?

**Not known:** the current package names for Effect's Postgres client and its Drizzle bridge on Effect 4 (the docs pages I tried returned 404). Check npm and the Effect-TS repository first.

**Pass:** an endpoint inserts a row and reads it back in one transaction; a forced failure rolls it back; 50 sequential requests leave no open connections (check the Neon dashboard).

**Rule from the Cloudflare and Better Auth guides:** never hold a pooled `pg` client at module scope on Workers. Build the database layer per request.

**Fallback:** plain Drizzle with `pg`, wrapped in one small Effect service by hand.

### Spike 0.4: MCP endpoint with Effect Schema inputs

**Question:** Can `/mcp` live in the same Worker and take tool inputs defined with Effect Schema?

**Known from the docs:**

```ts
import { createMcpHandler, getMcpAuthContext } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server"; // 2.3.1, install explicitly

const createServer = () => {
  const server = new McpServer({ name: "specline", version: "0.0.1" });
  server.registerTool("hello", { description: "...", inputSchema }, async (input) => ({
    content: [{ type: "text", text: "..." }],
  }));
  return server;
};
const handler = createMcpHandler(createServer); // pass the factory, call as handler(request, env, ctx)
```

Effect 4: `Schema.toStandardSchemaV1(schema)` and `Schema.toJsonSchemaDocument(schema)`, both from `"effect"`.

**Try:** `inputSchema: Schema.toStandardSchemaV1(Input)`. If the SDK only takes zod, register with the JSON Schema form and decode inside the handler with `Schema.decodeUnknown`.

**Pass:** `npx @modelcontextprotocol/inspector` lists the tool with the right input shape, a valid call succeeds, an invalid call returns a readable error. No zod in `package.json`.

**Fallback:** zod for MCP tool inputs only, generated in one place from the contract.

### Spike 0.5: Better Auth for people and agents

**Question:** Can Better Auth run in this Worker, sign a person in with Google, and act as the OAuth server that lets Claude Code call `/mcp` as that person?

**Known from the docs:**

- Node compatibility is on by default from compatibility date 2026-08-04; Workers populate `process.env` from 2025-04-01.
- The auth instance must not hold a pooled `pg` client at module scope, even through Hyperdrive. Create it per request from the database layer of spike 0.3, or use an HTTP-based driver.
- Workers KV cannot be its secondary storage. Keep everything in Postgres.
- `mcp()` from `@better-auth/mcp` makes the app an OAuth authorization server and protected resource. Do not also register `oauthProvider()`. It needs the JWT plugin, `/token` disabled, and on non-Node runtimes a custom transport for fetching client metadata documents (`@better-auth/cimd`). Dynamic client registration is opt-in; turn it on for older clients.
- On the MCP side, when our own code authenticates: `createMcpHandler(createServer, { authContext: { props } })`.

**Not known:** the Drizzle adapter setup with a per-request client, how Better Auth's handler mounts under Effect's HTTP module (it is a plain `(request) => Response`), and how to verify its access tokens in front of `createMcpHandler`.

**Steps:** (1) Google sign-in in the browser sets a session and `/api/me` returns the email. (2) An email not in `members` is refused. (3) `claude mcp add --transport http specline https://<worker>/mcp`, sign in, approve the consent screen, call `whoami`.

**Pass:** `whoami` returns the member's email and the client's name; a call with no token gets 401 with a `WWW-Authenticate` header pointing at the OAuth metadata; revoking the consent makes the next call fail.

Needs a Google OAuth client (Marek creates it; redirect URI is the spike Worker's `/api/auth/callback/google`).

**Fallback:** `@cloudflare/workers-oauth-provider` with Google as the upstream sign-in and a KV namespace for grants, plus our own small session cookie for the web app.

**After Phase 0:** update the technical plan with what the spikes decided, delete nothing in `spikes/` until Phase 6 is done.

---

## Phase 1: repository and the Markdown parser

### Task 1.1: scaffold the monorepo

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `.oxlintrc.json`, `.gitignore`
- Create: `packages/markdown/package.json`, `packages/markdown/tsconfig.json`, `packages/markdown/src/index.ts`

Copy the root scripts from the bank sandbox (`build`, `dev`, `typecheck`, `test`, `lint` through Turbo; `oxlint`; Node 22; pnpm 10).

**Check:** `pnpm install && pnpm typecheck && pnpm test && pnpm lint` all exit 0 (no tests yet).

### Task 1.2: parse a spec file into parts and sections

**Files:**
- Create: `packages/markdown/src/parse.ts`
- Test: `packages/markdown/src/parse.test.ts`

Dependencies: `unified`, `remark-parse`, `mdast-util-to-string`, `yaml`.

**Step 1: write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { parseSpecFile, SpecFileError } from "./parse";

const file = `---
title: Transfer approvals
type: spec
---

# Overview
A company sets a limit.

## Goals
- One

# Behaviour
Held until approved.

<!-- agent-handoff -->

# Data
One new record.
`;

describe("parseSpecFile", () => {
  it("reads frontmatter", () => {
    expect(parseSpecFile(file).frontmatter).toEqual({ title: "Transfer approvals", type: "spec" });
  });

  it("splits top-level headings into sections, in order", () => {
    expect(parseSpecFile(file).sections.map((s) => [s.part, s.key, s.position])).toEqual([
      ["readable", "overview", 0],
      ["readable", "behaviour", 1],
      ["handoff", "data", 0],
    ]);
  });

  it("keeps lower headings inside their section and leaves the title out", () => {
    const overview = parseSpecFile(file).sections[0];
    expect(overview.title).toBe("Overview");
    expect(overview.markdown).toBe("A company sets a limit.\n\n## Goals\n- One");
  });

  it("has no handoff sections when the marker is missing", () => {
    const { sections } = parseSpecFile("# Overview\nText");
    expect(sections.every((s) => s.part === "readable")).toBe(true);
  });

  it("does not treat a heading inside a code block as a section", () => {
    const { sections } = parseSpecFile("# API\n```\n# not a heading\n```");
    expect(sections).toHaveLength(1);
  });

  it("rejects text before the first section", () => {
    expect(() => parseSpecFile("Loose text\n\n# Overview")).toThrow(SpecFileError);
  });

  it("rejects text between the marker and the first handoff section", () => {
    expect(() => parseSpecFile("# Overview\na\n\n<!-- agent-handoff -->\n\nLoose\n\n# Data\nb")).toThrow(SpecFileError);
  });

  it("rejects two sections with the same name in one part", () => {
    expect(() => parseSpecFile("# Data\na\n\n# Data\nb")).toThrow(/Data/);
  });

  it("rejects a file with no sections", () => {
    expect(() => parseSpecFile("---\ntitle: x\n---\n")).toThrow(SpecFileError);
  });
});
```

**Step 2:** `pnpm --filter @specline/markdown test`. Expected: FAIL, cannot find `./parse`.

**Step 3: implement**

```ts
import { toString } from "mdast-util-to-string";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { parse as parseYaml } from "yaml";

export type Part = "readable" | "handoff";

export interface Section {
  part: Part;
  /** Stable name used in URLs, comments and MCP calls. */
  key: string;
  title: string;
  /** Order within its part, from 0. */
  position: number;
  /** The section's Markdown without its heading. */
  markdown: string;
}

export interface SpecFile {
  frontmatter: Record<string, unknown>;
  sections: Section[];
}

export class SpecFileError extends Error {}

export const HANDOFF_MARKER = "<!-- agent-handoff -->";
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export function parseSpecFile(source: string): SpecFile {
  const match = FRONTMATTER.exec(source);
  const frontmatter = match ? ((parseYaml(match[1] ?? "") as Record<string, unknown> | null) ?? {}) : {};
  const body = match ? source.slice(match[0].length) : source;

  const sections: Section[] = [];
  let part: Part = "readable";
  let open: { part: Part; title: string; start: number } | null = null;
  /** Where text that belongs to no section would start: the top of the file, or just after the marker. */
  let from = 0;

  const close = (end: number) => {
    if (!open) {
      if (body.slice(from, end).trim()) throw new SpecFileError("There is text that is not inside a section. Start each section with a top-level heading.");
      return;
    }
    const key = slug(open.title);
    if (sections.some((s) => s.part === open!.part && s.key === key)) {
      throw new SpecFileError(`Two sections are called "${open.title}".`);
    }
    sections.push({
      part: open.part,
      key,
      title: open.title,
      position: sections.filter((s) => s.part === open!.part).length,
      markdown: body.slice(open.start, end).trim(),
    });
    open = null;
  };

  for (const node of unified().use(remarkParse).parse(body).children) {
    const start = node.position!.start.offset!;
    if (node.type === "html" && node.value.trim() === HANDOFF_MARKER) {
      close(start);
      part = "handoff";
      from = node.position!.end.offset!;
    } else if (node.type === "heading" && node.depth === 1) {
      close(start);
      open = { part, title: toString(node), start: node.position!.end.offset! };
    }
  }
  close(body.length);

  if (sections.length === 0) throw new SpecFileError("The file has no sections. Start each section with a top-level heading.");
  return { frontmatter, sections };
}

function slug(title: string): string {
  return title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
```

**Step 4:** run the tests again. Expected: all pass.

**Step 5:** commit: `Add spec file parser`.

### Task 1.3: build a spec file back from its parts

**Files:** `packages/markdown/src/build.ts`, `packages/markdown/src/build.test.ts`

`buildSpecFile({ frontmatter, sections })` returns the Markdown. One property to test: for every sample in `parse.test.ts`, `parseSpecFile(buildSpecFile(parseSpecFile(x)))` equals `parseSpecFile(x)`. Needed for "Download Markdown" and for MCP `get_document`.

---

## Phase 2: contract, database, core

### Task 2.1: schemas in `packages/contract`

**Files:** `packages/contract/src/{document,revision,actor,errors}.ts`, tests beside each.

Effect Schema for: `DocumentType` (spec, research), `Status` (draft, in_progress, in_review, approved, rejected), `RevisionState`, `Part`, `Frontmatter` (title required, type, template, parent, links), `DocumentSummary` (the list row), `DocumentView` (header + sections of one revision), `Actor` (`memberId`, `role`, `viaAgent`, `clientName`). Tagged errors: `NotFound`, `NotAllowed`, `InvalidSpecFile`, `AlreadyDecided`, `WrongStatus`.

**Tests:** frontmatter without a title fails with a message naming `title`; an unknown status fails; a valid sample decodes.

### Task 2.2: tables and migrations

**Files:** `packages/core/src/db/schema.ts`, `packages/core/drizzle.config.ts`, `packages/core/migrations/*`

Proof-of-concept subset of the data model in the technical plan: `members`, Better Auth's generated tables, `documents`, `revisions`, `sections` (with a generated `tsvector` column and a GIN index), `reviews`, `events`. Leave out `templates`, `links`, `comments`, `agent_clients`.

**Check:** `pnpm --filter @specline/core db:generate` writes a migration; `db:migrate` against the dev stage's database succeeds; running it twice changes nothing.

### Task 2.3: test database

**Files:** `packages/core/src/test/db.ts`, `docker-compose.yml`

Tests run against a real Postgres at `TEST_DATABASE_URL` (local container). Each test file gets a fresh schema: create, migrate, drop. No mocks of the database.

**Check:** a test that inserts a member and reads it back passes; two test files run in parallel without seeing each other's rows.

### Task 2.4: core functions

One file and one test file per function in `packages/core/src/`. Each takes the `Actor` and the database from Effect context (API confirmed in spike 0.3). Test cases are the product rules:

| Function | Test cases |
| --- | --- |
| `createDocument(markdown)` | Makes a document in Draft with revision 1 and its sections. Invalid file fails with `InvalidSpecFile` and writes nothing. Records `viaAgent` on the revision and an event. |
| `submitRevision(documentId, markdown)` | Draft: new revision becomes latest. Approved: new revision is `proposed` and the approved one stays live. Unknown document: `NotFound`. |
| `getDocument(id, { revision, part, section })` | Default is the approved revision, or the latest when none is approved. `part: "handoff"` returns only handoff sections. |
| `getTree(rootId?)` | Returns parents before children; a document with no parent is a root. |
| `searchDocuments(query, { type, status })` | Finds a word in section text; filters apply; returns the section that matched. |
| `requestReview(documentId, reviewerIds)` | Draft or In Progress becomes In Review and makes pending reviews. From Approved: `WrongStatus`. |
| `decide(revisionId, "approved" \| "changes_requested", reason?)` | An actor with `viaAgent: true` fails with `NotAllowed`. A second decision by the same reviewer fails with `AlreadyDecided`. Enough approvals set the revision and document to Approved. Changes requested returns the document to In Progress. |
| `reportProgress(documentId, text)` | Writes an event that `listDocuments` shows as the last change for 10 minutes. |
| `listDocuments()` | The rows the dashboard and the Specs page need, with path, status, owner and last change. |

Commit after each function.

---

## Phase 3: MCP

### Task 3.1: the six tools

**Files:** `apps/api/src/mcp/server.ts`, `apps/api/src/mcp/tools/*.ts`, test beside each.

`search_documents`, `get_document`, `get_tree`, `create_document`, `submit_revision`, `request_review`, plus `report_progress`. Each tool: decode input with the contract schema, build the actor from `getMcpAuthContext()?.props` with `viaAgent: true`, run the core function, turn tagged errors into a readable tool error. Registration form from spike 0.4.

Until Phase 4, the actor comes from a `DEV_ACTOR_EMAIL` secret so agents can write real specs straight away. Remove it in Task 4.3.

**Tests:** call each tool handler directly with a test actor: happy path, invalid input, and `NotAllowed` mapped to a tool error.

**Check by hand:** connect Claude Code to the dev stage, ask it to write a spec for "Account nicknames" following the file format in the technical plan, and see the document in the database with both parts.

---

## Phase 4: sign-in

### Task 4.1: Better Auth with Google for the web app

**Files:** `apps/api/src/auth/auth.ts` (builds the per-request instance), `apps/api/src/auth/actor.ts`, `packages/core/src/db/auth-schema.ts` (generated by Better Auth's CLI), tests.

Google is the only sign-in method. A hook at sign-in looks the email up in `members`: found, it links `members.user_id`; not found, it refuses and shows a plain "You have not been invited" page. `actor.ts` turns a Better Auth session into the `Actor` that `core` takes. Members are seeded by a script: `pnpm seed:member <email> <name> <role>`.

**Tests:** a request with a valid session yields the right actor; no session yields 401; an email not in `members` gets no session; a removed member's existing session is refused.

### Task 4.2: OAuth for agents

**Files:** `apps/api/src/auth/mcp.ts`, `apps/web/src/pages/Consent.tsx` (from spike 0.5).

Add the MCP plugin to the auth instance. The authorize step reuses the web session when there is one and otherwise goes through Google. The consent screen names the client and says what it can and cannot do (cannot approve, reject or delete). The MCP handler gets `props` with `memberId` and the client name, and builds the actor with `viaAgent: true`.

### Task 4.3: remove the development actor

Delete `DEV_ACTOR_EMAIL` and its code path. **Check:** an MCP call without a token gets 401 with the `WWW-Authenticate` header that points at the OAuth metadata.

---

## Phase 5: web app

Port the mockups in `design/`. Copy `design/brand.css` to `apps/web/src/styles.css` unchanged and keep its class names, so the mockups stay a usable reference.

### Task 5.1: scaffold and layout

**Files:** `apps/web/{package.json,vite.config.ts,index.html}`, `apps/web/src/{main.tsx,router.tsx,api.ts,ui.tsx,pages/Layout.tsx}`

Top bar with the logo and Dashboard, Specs (Templates and Settings are not built in the proof of concept; leave them out of the bar). `api.ts` wraps the client derived from the API definition (spike 0.2), so every response is already decoded with the contract schemas. Signed-out visitors are sent to Google sign-in through Better Auth's client. The Worker serves the built app as static assets and falls back to `index.html` for unknown paths (binding from spike 0.1).

### Task 5.2: API routes the pages need

**Files:** `apps/api/src/routes/{documents,me}.ts`, tests.

`GET /api/me`, `GET /api/documents`, `GET /api/documents/:id` (optional `?revision=`), `POST /api/revisions/:id/decision`. Shell from spike 0.2. **Tests:** no cookie gives 401; each route returns the contract shape; tagged errors map to 403, 404 and 409.

### Task 5.3: Dashboard

`pages/Dashboard.tsx`: "Waiting for your review", "In progress", "Other recent changes", as in `design/index.html`. Empty state for each list.

### Task 5.4: Specs

`pages/Specs.tsx`: Tree (collapsible), By status, Recent, as in `design/specs.html`. The arrangement is kept in the URL (`?view=status`).

### Task 5.5: Spec page

`pages/Spec.tsx` and `Markdown.tsx`: slim header, Readable / Agent handoff switch, section tabs, "About this spec" underneath, as in `design/spec.html`. Part and section are in the URL (`/specs/$id/$part/$section`). Markdown through `react-markdown` with `rehype-sanitize`; Mermaid blocks load the library on first use.

**Tests (vitest + Testing Library):** a `<script>` in a section is not rendered; switching part shows that part's first section; an unknown section shows "This spec has no section called …".

### Task 5.6: review

On the Spec page for a reviewer with a pending review: "Approve" and "Request changes" (with a required reason). After a decision the status tag and "About this spec" update without a reload. The buttons do not appear on the Agent handoff side, and a line says the handoff is not part of the review.

---

## Phase 6: prove the loop and wire up CI

### Task 6.1: the demonstration

Script it in `docs/poc-demo.md` and run it on the production stage:

1. Agent A (Claude Code, signed in as Marek) is asked to write a spec. It calls `get_tree`, `create_document`, `report_progress`, `request_review`.
2. Marek opens the dashboard, sees it under "Waiting for your review", reads the Readable side, approves.
3. Agent B (a different client) calls `search_documents` and `get_document` with `part: "handoff"` and gets the approved handoff.
4. Agent B tries to approve a revision and is refused.

Record what was slow, confusing or missing. That list is the input to "decide what comes next".

### Task 6.2: CI

**Files:** `.github/workflows/{ci.yml,preview.yml,deploy.yml}`

`ci.yml`: typecheck, test (with a Postgres service), lint. `preview.yml`: `alchemy deploy --stage pr-<number> --yes` on open and update, `alchemy destroy` on close. `deploy.yml`: production stage on merge to `main`, then migrations. Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `NEON_API_KEY`, Google client ID and secret, Better Auth secret.

---

## What Marek needs to provide

- A Cloudflare account and API token, and a Neon API key.
- A Google OAuth client (Phase 0, spike 0.5) with the redirect URIs for the dev and production stages.
- A domain or the decision to use the default `workers.dev` address.
- Answers to the open questions in the technical plan (handoff-only changes and review; reviewers needed; who uploads templates).
