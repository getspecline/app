import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import { AGENT_GUIDE } from "@specline/contract";
import { fromPool } from "@specline/core/db";
import { MIGRATIONS } from "@specline/core/migrate";
import { emptyDatabase } from "@specline/core/test";
import { IMAGES } from "@specline/core/test/images";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Mail } from "./mailer.ts";
import { type McpAccess, makeMcpHandler } from "./mcp.ts";
import { serverLayer } from "./server.ts";
import { signUploadToken, type UploadToken, UPLOAD_LINK_SECONDS } from "./upload-token.ts";

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });

// A browser navigation: the web app's fallback answers only requests that accept HTML.
const html = { accept: "text/html" };

// Created first so its drop runs last: after-hooks run in reverse order, after the server stops.
const databaseUrl = await emptyDatabase();
let base = "";
const SECRET = "s".repeat(32);
let fiber: Fiber.Fiber<unknown, unknown>;
// Emails the server sends, newest last; nothing goes over the network.
const sent: Mail[] = [];
const mailer = { send: async (mail: Mail) => void sent.push(mail) };

beforeAll(async () => {
  const webDir = await mkdtemp(join(tmpdir(), "specline-web-"));
  await writeFile(join(webDir, "index.html"), "<!doctype html><title>specline</title>");
  const port = await freePort();
  base = `http://localhost:${port}`;
  const config = {
    port,
    databaseUrl,
    webDir,
    migrationsDir: MIGRATIONS,
    demoSignIn: false,
    mail: null,
    storage: null,
    auth: { baseURL: base, secret: SECRET, trustUnverifiedEmails: false, google: null },
  };
  fiber = Effect.runFork(Layer.launch(serverLayer(config, mailer)));
  for (let i = 0; i < 100; i++) {
    const ok = await fetch(`${base}/healthz`).then((r) => r.ok, () => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not become healthy");
});

afterAll(() => Effect.runPromise(Fiber.interrupt(fiber)));

const json = { "content-type": "application/json" };

/** Signs a person up; answers their session cookie. */
const signUp = async (email: string, name: string, password = "correct horse battery") => {
  const response = await fetch(`${base}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { ...json, origin: base },
    body: JSON.stringify({ email, password, name }),
  });
  expect(response.status).toBe(200);
  return response.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
};

const post = (path: string, body: object) =>
  fetch(`${base}/api/auth/${path}`, { method: "POST", headers: { ...json, origin: base }, body: JSON.stringify(body) });

const me = (cookie: string) => fetch(`${base}/api/me`, { headers: { cookie } }).then((r) => r.json());

/** The link in the nth email to this address, waiting for it: the server sends some in the background. */
const linkTo = async (email: string, nth = 1) => {
  for (let i = 0; i < 50; i++) {
    const link = sent.filter((m) => m.to === email)[nth - 1]?.text.match(/https?:\/\/\S+/)?.[0];
    if (link) return link;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`no link ${nth} mailed to ${email}`);
};

/** A new account with a workspace of its own, as its admin. */
const workspaceAdmin = async (email: string, name: string) => {
  const cookie = await signUp(email, name);
  const created = await fetch(`${base}/api/workspaces`, { method: "POST", headers: { ...json, cookie }, body: JSON.stringify({ name: `${name}'s` }) });
  const { workspace } = (await created.json()) as { workspace: { slug: string } };
  const invite = async (email: string, name: string) => {
    const invited = await fetch(`${base}/api/team`, {
      method: "POST",
      headers: { ...json, cookie, "x-specline-workspace": workspace.slug },
      body: JSON.stringify({ email, name, role: "member" }),
    });
    expect(invited.status).toBe(200);
  };
  return { slug: workspace.slug, invite, cookie };
};

describe("server", () => {
  it("is healthy once migrated", async () => {
    expect(await fetch(`${base}/healthz`).then((r) => r.text())).toBe("ok");
  });

  it("serves the web app for client-side routes", async () => {
    const response = await fetch(`${base}/acme/specs/123`, { headers: html });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("<title>specline</title>");
  });

  it("does not answer unknown API paths with the web app", async () => {
    expect((await fetch(`${base}/api/nope`, { headers: html })).status).toBe(404);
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

  it("verifies an email address through the link it mails", async () => {
    const cookie = await signUp("grace@example.com", "Grace");
    const link = await linkTo("grace@example.com");
    expect(sent.filter((m) => m.to === "grace@example.com")).toHaveLength(1);
    expect(await me(cookie)).toMatchObject({ emailVerified: false });
    // Followed where Grace is signed in: back into the app.
    const followed = await fetch(link, { headers: { cookie }, redirect: "manual" });
    expect(followed.status).toBe(302);
    expect(followed.headers.get("location")).toBe("/");
    expect(await me(cookie)).toMatchObject({ emailVerified: true });
  });

  it("verifies only for the account's own session", async () => {
    // Anyone can sign up with someone else's address; following the link must not prove it for them.
    const { invite, slug } = await workspaceAdmin("kim@example.com", "Kim");
    await invite("joan@example.com", "Joan");
    const joan = await signUp("joan@example.com", "Joan");
    const link = await linkTo("joan@example.com");
    const other = await signUp("otto@example.com", "Otto");
    for (const cookie of [undefined, other]) {
      const followed = await fetch(link, { headers: cookie ? { cookie } : {}, redirect: "manual" });
      // To sign-in, which comes back to the link afterwards.
      const landing = new URL(followed.headers.get("location") ?? "", base);
      expect(landing.pathname).toBe("/login");
      expect(landing.searchParams.get("next")).toBe(link.slice(base.length));
      expect(await me(joan)).toMatchObject({ emailVerified: false, workspaces: [] });
    }
    await fetch(link, { headers: { cookie: joan }, redirect: "manual" });
    expect(await me(joan)).toMatchObject({ emailVerified: true, workspaces: [{ workspace: { slug } }] });
  });

  it("joins an invited workspace once the address is verified", async () => {
    const { invite, slug } = await workspaceAdmin("lin@example.com", "Lin");
    await invite("bob@example.com", "Bob");
    const bob = await signUp("bob@example.com", "Bob");
    expect(await me(bob)).toMatchObject({ emailVerified: false, workspaces: [] });
    await fetch(await linkTo("bob@example.com"), { headers: { cookie: bob }, redirect: "manual" });
    expect(await me(bob)).toMatchObject({ emailVerified: true, workspaces: [{ workspace: { slug } }] });
  });

  /** Requests a reset for the address and sets a new password through the mailed link. */
  const resetPassword = async (email: string, newPassword: string, nth: number) => {
    expect((await post("request-password-reset", { email, redirectTo: "/reset-password" })).status).toBe(200);
    // The link lands on the web page that asks for the new password, with the token.
    const followed = await fetch(await linkTo(email, nth), { redirect: "manual" });
    const landing = new URL(followed.headers.get("location") ?? "", base);
    expect(landing.pathname).toBe("/reset-password");
    expect((await post("reset-password", { token: landing.searchParams.get("token"), newPassword })).status).toBe(200);
  };

  it("resets a forgotten password through the link it mails", async () => {
    await signUp("hedy@example.com", "Hedy", "old password 1");
    // The first email confirms the address; the second resets the password.
    await resetPassword("hedy@example.com", "new password 2", 2);
    expect((await post("sign-in/email", { email: "hedy@example.com", password: "new password 2" })).status).toBe(200);
    expect((await post("sign-in/email", { email: "hedy@example.com", password: "old password 1" })).status).toBe(401);
  });

  it("gives an address squatted before the invite back to its owner through a reset", async () => {
    const squatter = await signUp("carol@example.com", "Mallory", "squatter password");
    const { invite, slug } = await workspaceAdmin("ines@example.com", "Ines");
    await invite("carol@example.com", "Carol");
    // The real Carol cannot sign in, so she resets the password: that proves the inbox is hers.
    await resetPassword("carol@example.com", "carol's own password", 2);
    const signedIn = await post("sign-in/email", { email: "carol@example.com", password: "carol's own password" });
    const carol = signedIn.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    expect(await me(carol)).toMatchObject({ emailVerified: true, workspaces: [{ workspace: { slug } }] });
    expect((await fetch(`${base}/api/me`, { headers: { cookie: squatter } })).status).toBe(401);
    expect((await post("sign-in/email", { email: "carol@example.com", password: "squatter password" })).status).toBe(401);
  });

  it("reports demo and Google sign-in as off", async () => {
    expect(await fetch(`${base}/api/sign-in-methods`).then((r) => r.json())).toEqual({ demo: false, google: false });
  });
});

describe("upload links", () => {
  const pool = new Pool({ connectionString: databaseUrl });
  afterAll(() => pool.end());
  let cookie = "";
  let access: McpAccess;
  const member = () => access.members[0]!;

  beforeAll(async () => {
    const admin = await workspaceAdmin("uma@example.com", "Uma");
    cookie = admin.cookie;
    const { rows } = await pool.query(
      `select m.id as "memberId", m.workspace_id as "workspaceId", m.name, m.role, w.slug as "workspaceSlug", w.name as "workspaceName"
       from members m join workspaces w on w.id = m.workspace_id where w.slug = $1`,
      [admin.slug],
    );
    await pool.query(`insert into oauth_client (id, client_id, redirect_uris, name) values ('c1', 'claude-code', '{}', 'Claude Code')`);
    access = { clientId: "claude-code", clientName: "Claude Code", members: rows };
  });

  /** Calls an MCP tool as Uma's agent; answers its text and whether it is an error. */
  const callTool = async (name: string, args: Record<string, unknown> = {}) => {
    const mcp = makeMcpHandler(fromPool(pool), { baseURL: base, secret: SECRET });
    const response = await mcp.fetch(
      new Request(`${base}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: name === "tools/list" ? name : "tools/call", params: name === "tools/list" ? {} : { name, arguments: args } }),
      }),
      { authInfo: { token: "", clientId: access.clientId, scopes: [], extra: { access } } },
    );
    // Without a session the SDK answers over its legacy stream: one `data:` line.
    const body = await response.text();
    const message = body.startsWith("{") ? body : body.split("\n").find((line) => line.startsWith("data: "))!.slice(6);
    return (JSON.parse(message) as { result: { content?: { text: string }[]; isError?: boolean; tools?: { name: string; inputSchema: { properties: object } }[] } }).result;
  };

  it("collects preview candidates through MCP without publishing Knowledge", async () => {
    const tool = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await callTool(name, args);
      expect(result.isError, result.content?.[0]?.text).not.toBe(true);
      return JSON.parse(result.content![0]!.text);
    };
    const before = await tool("list_knowledge");
    const start = { repo: "fixture", branch: "main", scope: { kind: "repository" }, comparison: "diff",
      base: "b".repeat(40), target: { kind: "commit", sha: "a".repeat(40) }, requestId: "first" };
    expect((await callTool("start_discovery", { ...start, workspace: "not-authorized" })).isError).toBe(true);
    const { runId } = await tool("start_discovery", start);
    const items = [{ path: "new.ts", status: "added" }];
    const hash = (await import("node:crypto")).createHash("sha256").update(JSON.stringify(items)).digest("hex");
    const input = { runId, items, batchId: "one", batchNo: 0, seal: { count: 1, batches: 1, hash } };
    expect(await tool("submit_changes", input)).toMatchObject({ status: "analyzing", taskCount: 1 });
    expect(await tool("get_discovery_state", { section: "tasks", runId })).toMatchObject({
      items: [{ finding: { reasons: items } }],
    });
    await tool("finish_discovery", { runId, action: "pause", requestId: "pause" });
    expect(await tool("start_discovery", { resumeRunId: runId, requestId: "resume", target: start.target }))
      .toMatchObject({ status: "analyzing" });
    const taskId = (await tool("get_discovery_state", { section: "tasks", runId })).items[0].id;
    const decision = { taskId, paths: ["new.ts"], outcome: "missing", origin: "new", documentKey: "new-flow", reason: "New workflow" };
    expect((await callTool("resolve_discovery", { runId, requestId: "bad", decisions: [{ ...decision, sha: "fake" }] })).isError).toBe(true);
    await tool("resolve_discovery", { runId, requestId: "decide", decisions: [decision] });
    const { proposalId } = await tool("save_discovery_proposal", { runId, requestId: "save", documentKey: "new-flow",
      taskIds: [taskId], baseRevision: 0, parent: null, title: "New flow", kind: "feature", reasons: [{ blockIndex: 0, taskId }],
      blocks: [{ title: "New", content: "Review a request.", type: "rule", evidence: "direct",
        sources: [{ repository: "fixture", path: "new.ts", commit: start.target.sha }] }] });
    expect(await tool("get_discovery_proposal", { runId, proposalId })).toMatchObject({ original: null, baseRevision: null });
    await tool("finish_discovery", { runId, action: "finish", requestId: "done", inventoryComplete: true });
    await tool("discard_discovery_proposals", { runId, proposalIds: [proposalId], requestId: "discard" });
    expect(await tool("get_discovery_state", { runId, section: "report" })).toMatchObject({
      coverage: "full", totals: { products: 1 }, items: [{ proposalId, discarded: true }],
    });
    expect(await tool("list_knowledge")).toEqual(before);
  });

  it("round-trips an evidenced Mermaid workflow under a product module", async () => {
    const headers = { ...json, cookie, "x-specline-workspace": member().workspaceSlug };
    const source = { repository: "test", path: "payments.ts", commit: "abcdef0" };
    const block = { title: "Payment decisions", type: "description", content: "Review outgoing payments.", evidence: "direct", sources: [source] };
    const content = ["```mermaid", "flowchart TD", "  A[Review] -->|Approve| B[Queue]", "  A -->|Reject| C[Stop]", "```"].join("\n");
    for (const draft of [
      { slug: "payments", title: "Payments", kind: "module", parentSlug: null, blocks: [block] },
      { slug: "review", title: "Review", kind: "feature", parentSlug: "payments", blocks: [{ ...block, type: "flow", content }] },
    ]) {
      const result = await callTool("write_knowledge", { ...draft, expectedRevision: 0 });
      expect(result.isError, result.content?.[0]?.text).not.toBe(true);
    }
    const tree = await (await fetch(base + "/api/knowledge", { headers })).json();
    expect(tree).toContainEqual(expect.objectContaining({ slug: "payments", kind: "module", parentSlug: null }));
    const saved = await (await fetch(base + "/api/knowledge/review", { headers })).json();
    expect(saved.parentSlug).toBe("payments");
    expect(saved.revisions[0].content.blocks[0]).toMatchObject({ type: "flow", content, sources: [source] });
  });

  it("reuses a moved entry during repeated MCP discovery without a duplicate or new revision", async () => {
    const headers = { ...json, cookie, "x-specline-workspace": member().workspaceSlug };
    const tool = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await callTool(name, args);
      expect(result.isError, result.content?.[0]?.text).not.toBe(true);
      return JSON.parse(result.content![0]!.text);
    };
    const blocks = [{ title: "Access scope", content: "Per account", type: "rule", evidence: "inferred", sources: [] }];
    const create = (slug: string, parentSlug: string | null) =>
      tool("write_knowledge", { slug, parentSlug, title: slug, kind: "feature", expectedRevision: 0, blocks });
    await create("roles", null);
    await create("accounts", null);
    await create("assignments", "roles");
    const response = await fetch(base + "/api/knowledge/assignments/move", {
      method: "POST", headers, body: JSON.stringify({ parentSlug: "accounts", expectedParentSlug: "roles" }),
    });
    expect(response.status).toBe(200);
    for (let run = 0; run < 2; run++) {
      const tree = await tool("list_knowledge");
      const entry = tree.find((item: { slug: string }) => item.slug === "assignments");
      expect(entry).toMatchObject({ parentSlug: "accounts", topics: ["Access scope"] });
      const { content, latest } = await tool("get_knowledge", { slug: entry.slug });
      const saved = await tool("write_knowledge", {
        slug: entry.slug, expectedRevision: latest, title: content.title, kind: content.kind, blocks: content.blocks,
      });
      expect(saved).toMatchObject({ revision: 1, parentSlug: "accounts" });
      expect(await tool("list_knowledge")).toEqual(tree);
    }
  });

  it("publishes an agent finding, verifies it over HTTP and rejects stale verification", async () => {
    const headers = { ...json, cookie, "x-specline-workspace": member().workspaceSlug };
    const slug = "invitations";
    const block = { title:"Who can invite", type:"rule", content:"Admins only", evidence:"direct",
      sources:[{repository:"specline",path:"members.ts",commit:"abcdef0",explanation:"Rejects invitations from non-admins."}] };
    const draft = { slug, title:"Invitations", kind:"feature", expectedRevision:0, blocks:[block] };
    const saved = await callTool("write_knowledge",draft);
    expect(saved.isError, saved.content?.[0]?.text).not.toBe(true);
    const id = JSON.parse(saved.content![0]!.text).content.blocks[0].id;
    const url = base+"/api/knowledge/"+slug;
    const entry = await (await fetch(url, { headers })).json();
    expect(entry.revisions[0].content.blocks[0].sources).toEqual(block.sources);
    expect(entry).toMatchObject({ checks: [], warnings: [] });
    const flag = (revision: number) => fetch(url + "/regression", {
      method: "POST", headers, body: JSON.stringify({ revision, warningId: crypto.randomUUID() }),
    });
    expect((await flag(1)).status).toBe(404);
    expect((await flag(2)).status).toBe(409);
    const verify = (verified?: boolean) => fetch(url+"/verify",{method:"POST",headers,body:JSON.stringify({revision:1,blockId:id,verified})});
    expect((await verify()).status).toBe(200);
    expect((await (await fetch(url,{headers})).json()).verified).toMatchObject([{ mine: true }]);
    expect((await verify(false)).status).toBe(200);
    expect((await (await fetch(url,{headers})).json()).verified).toEqual([]);
    expect((await verify(true)).status).toBe(200);
    const auto = await callTool("search_context", { query: "Who can invite admins?", limit: 5 });
    const suggestions = JSON.parse(auto.content![0]!.text);
    expect(["semantic", "fulltext"]).toContain(suggestions.mode);
    expect(suggestions.results).toEqual(expect.arrayContaining([expect.objectContaining({ slug })]));
    const search = await callTool("search_context", { query: "admins", mode: "fulltext", limit: 1 });
    const hit = JSON.parse(search.content![0]!.text).results[0];
    expect(hit).toMatchObject({ slug, revision: 1, blockId: id, evidence: "direct" });
    const ref = { slug, revision: hit.revision, blockId: hit.blockId };
    const read = await callTool("read_context", ref);
    const confirmed = JSON.parse(read.content![0]!.text);
    expect(confirmed.blocks[0]).toMatchObject({ ...block, verified: { mine: true } });
    expect(confirmed.entryId).toBe(hit.entryId);
    const entryIds = [confirmed.entryId];
    const health = await callTool("graph_health", { limit: 1 });
    expect(JSON.parse(health.content![0]!.text)).toMatchObject({ total: 0, items: [] });
    expect((await callTool("graph_health", { workspace: "not-authorized" })).isError).toBe(true);
    const trace = await callTool("trace_impact", { entryIds, searchEntryIds: entryIds });
    expect(JSON.parse(trace.content![0]!.text).shortlist).toMatchObject([{ slug, searchRank: 1, root: true, supported: false }]);
    expect(JSON.parse(trace.content![0]!.text)).toMatchObject({
      roots: [{ slug, revision: 1 }], results: [], unlinked: entryIds, truncated: false,
    });
    expect((await callTool("trace_impact", { entryIds, depth: 3 })).isError).toBe(true);
    expect((await callTool("trace_impact", { entryIds, workspace: "not-authorized" })).isError).toBe(true);
    expect((await callTool("search_context", { query: "admins", workspace: "not-authorized" })).isError).toBe(true);
    const update = await callTool("write_knowledge",{...draft,expectedRevision:1,blocks:[{...block,id,content:"Human admins only"}]});
    expect(update.isError).not.toBe(true);
    expect((await callTool("read_context", ref)).isError).toBe(true);
    expect((await verify()).status).toBe(409);
    expect(JSON.parse((await callTool("get_knowledge",{slug})).content![0]!.text).verified).toEqual([]);
  });

  /** A link from upload_asset, and the command it gives. */
  const uploadLink = async (filename: string, alt?: string) => {
    const result = await callTool("upload_asset", { filename, alt });
    const text = result.content![0]!.text;
    expect(result.isError).toBeFalsy();
    return { text, link: text.match(/"(http\S+\/uploads\/[^"]+)"/)![1]! };
  };

  /** A link signed here, for the cases an agent cannot ask for: expired, or for a member removed since. */
  const signedLink = (over: Partial<UploadToken> = {}) =>
    `${base}/uploads/${signUploadToken(SECRET, {
      f: crypto.randomUUID(),
      w: member().workspaceId,
      m: member().memberId,
      n: "shot.png",
      a: "A shot",
      e: Math.floor(Date.now() / 1000) + UPLOAD_LINK_SECONDS,
      ...over,
    })}`;

  const put = (link: string, body: Uint8Array<ArrayBuffer>) => fetch(link, { method: "PUT", body });

  // R1
  it("gives a link under the base URL and a curl command that sends the file", async () => {
    const { text, link } = await uploadLink("team-desktop.png", "Team page");
    expect(link.startsWith(`${base}/uploads/`)).toBe(true);
    expect(text).toContain(`curl -sS --fail-with-body -T team-desktop.png "${link}"`);
    expect(text).toContain("15 minutes");
  });

  // R2
  it("takes no file bytes", async () => {
    const tools = (await callTool("tools/list")).tools!;
    const upload = tools.find((t) => t.name === "upload_asset")!;
    expect(Object.keys(upload.inputSchema.properties).sort()).toEqual(["alt", "filename", "workspace"]);
  });

  // R5, R6
  it("stores the file and answers the Markdown to embed", async () => {
    const { link } = await uploadLink("team-desktop.png", "Team page with roles");
    const response = await put(link, IMAGES.png);
    expect(response.status).toBe(201);
    expect(response.headers.get("content-type")).toContain("text/markdown");
    const markdown = await response.text();
    const id = markdown.match(/^!\[Team page with roles\]\(\/files\/([0-9a-f-]{36}) "Caption shown under the image"\)$/m)?.[1];
    expect(id).toBeDefined();
    const { rows } = await pool.query(`select workspace_id, uploaded_by, via_agent, filename from files where id = $1`, [id]);
    expect(rows).toEqual([{ workspace_id: member().workspaceId, uploaded_by: member().memberId, via_agent: true, filename: "team-desktop.png" }]);
  });

  // R4
  it("takes one file per link", async () => {
    const { link } = await uploadLink("once.png");
    const first = await (await put(link, IMAGES.png)).text();
    const again = await put(link, IMAGES.png.with(20, 0));
    expect(again.status).toBe(409);
    expect(await again.text()).toBe("This upload link was already used.");
    const id = first.match(/\/files\/([0-9a-f-]{36})/)![1];
    const stored = await fetch(`${base}/files/${id}`, { headers: { cookie } });
    expect(new Uint8Array(await stored.arrayBuffer())).toEqual(IMAGES.png);
  });

  // R3
  it("refuses a link after 15 minutes", async () => {
    const response = await put(signedLink({ e: Math.floor(Date.now() / 1000) - 1 }), IMAGES.png);
    expect(response.status).toBe(410);
    expect(await response.text()).toBe("This upload link expired. Call upload_asset again.");
  });

  // R7
  it("keeps today's limits", async () => {
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(IMAGES.png);
    const tooBig = await put(signedLink(), big);
    expect(tooBig.status).toBe(413);
    expect(await tooBig.text()).toBe("Files can be at most 5 MB.");
    // A body longer than its content-length claims is cut off at the limit all the same.
    const streamed = await fetch(signedLink(), {
      method: "PUT",
      body: new ReadableStream({ start: (c) => (c.enqueue(big), c.close()) }),
      duplex: "half",
    } as RequestInit);
    expect(streamed.status).toBe(413);
    const empty = await put(signedLink(), new Uint8Array());
    expect(empty.status).toBe(400);
    expect(await empty.text()).toBe("The file is empty.");
    const svg = await callTool("upload_asset", { filename: "architecture.svg" });
    expect(svg.isError).toBe(true);
    expect(svg.content![0]!.text).toContain("mermaid");
    expect(svg.content![0]!.text).not.toContain("/uploads/");
  });

  // R8 through the route
  it("refuses contents that are not the image the name says", async () => {
    const response = await put(signedLink({ n: "team-desktop.png" }), IMAGES.jpeg);
    expect(response.status).toBe(400);
    expect(await response.text()).toBe("The file is not a PNG image.");
  });

  // R9
  it("keeps the image after its link expired", async () => {
    const { link } = await uploadLink("kept.png");
    const id = (await (await put(link, IMAGES.png)).text()).match(/\/files\/([0-9a-f-]{36})/)![1];
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + (UPLOAD_LINK_SECONDS + 60) * 1000 });
    try {
      expect((await put(link, IMAGES.png)).status).toBe(410);
      const file = await fetch(`${base}/files/${id}`, { headers: { cookie } });
      expect(file.status).toBe(200);
      expect(new Uint8Array(await file.arrayBuffer())).toEqual(IMAGES.png);
    } finally {
      vi.useRealTimers();
    }
  });

  // R10
  it("refuses a link for a member removed since", async () => {
    const { rows } = await pool.query(
      `insert into members (workspace_id, email, name, role) values ($1, 'leaver@example.com', 'Leaver', 'member') returning id`,
      [member().workspaceId],
    );
    const link = signedLink({ m: rows[0].id });
    await pool.query(`update members set removed_at = now() where id = $1`, [rows[0].id]);
    const response = await put(link, IMAGES.png);
    expect(response.status).toBe(403);
    expect(await response.text()).toBe("This upload link is not valid.");
  });

  // R11
  it("refuses a link with its token changed", async () => {
    const link = signedLink();
    const token = link.slice(link.lastIndexOf("/") + 1);
    const dot = token.indexOf(".");
    for (const index of [1, dot + 1]) {
      const changed = token.slice(0, index) + (token[index] === "A" ? "B" : "A") + token.slice(index + 1);
      const response = await put(`${base}/uploads/${changed}`, IMAGES.png);
      expect(response.status).toBe(403);
      expect(await response.text()).toBe("This upload link is not valid.");
    }
  });

  // R12
  it("tells agents in the guide to call upload_asset and run the curl command", async () => {
    const guide = (await callTool("get_guide")).content![0]!.text;
    expect(guide).toBe(AGENT_GUIDE);
    const screenshots = guide.slice(guide.indexOf("Screenshots"));
    expect(screenshots).toMatch(/upload_asset[^\n]*curl/);
  });
});
