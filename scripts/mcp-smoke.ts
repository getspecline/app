// End-to-end check against the local stack: signs in as a seeded member, runs the OAuth flow an MCP
// client runs (discovery, registration, consent, token), then calls the tools. Run: node scripts/mcp-smoke.ts [base URL],
// e.g. node scripts/mcp-smoke.ts https://specline.localhost for `pnpm dev:named`. Defaults to http://localhost:1337.
// Needs DEMO_SIGN_IN=true: it signs in as the demo user. Creates an "Account nicknames" spec with a few comments,
// requests changes on it, then disconnects the agent it connected.
const BASE = (process.argv[2] ?? "http://localhost:1337").replace(/\/$/, "");
const REDIRECT = "http://127.0.0.1:9999/callback";
const cookies = new Map<string, string>();
const jar = () => [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
const keep = (res: Response) => { for (const c of res.headers.getSetCookie()) { const [kv] = c.split(";"); const [k, ...v] = kv!.split("="); cookies.set(k!, v.join("=")); } return res; };
const req = (path: string, init: RequestInit = {}) => fetch(BASE + path, { redirect: "manual", ...init, headers: { origin: BASE, cookie: jar(), ...init.headers } }).then(keep);
const step = (name: string, value: unknown) => console.log(`• ${name}:`, typeof value === "string" ? value.slice(0, 300) : JSON.stringify(value).slice(0, 300));

// 1. The person signs in, here with the demo button's endpoint.
let r = await req("/api/demo/sign-in", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
step("sign in as demo user", r.status);
// HTTP API calls name the workspace in a header: the demo user's first one, where the agent is bound too.
const me = await (await req("/api/me")).json() as { workspaces: Array<{ workspace: { slug: string } }> };
const workspace = me.workspaces[0]?.workspace.slug;
if (!workspace) throw new Error("The demo user is in no workspace.");
step("workspace", workspace);

// 2. Discovery, as an MCP client does it.
const challenge = (await fetch(BASE + "/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).headers.get("www-authenticate")!;
const prm = await (await fetch(challenge.match(/resource_metadata="([^"]+)"/)![1]!)).json() as { resource: string; authorization_servers: string[] };
const as = await (await fetch(`${BASE}/.well-known/oauth-authorization-server${new URL(prm.authorization_servers[0]!).pathname}`)).json() as Record<string, string>;
step("discovery", { resource: prm.resource, token: as.token_endpoint });

// 3. Dynamic client registration.
const client = await (await fetch(as.registration_endpoint!, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Smoke test agent", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }) })).json() as { client_id: string };
step("registered", client.client_id);

// 4. Authorize with PKCE, then consent.
const verifier = crypto.randomUUID() + crypto.randomUUID();
const challengeB64 = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const query = new URLSearchParams({ response_type: "code", client_id: client.client_id, redirect_uri: REDIRECT, scope: "openid offline_access", state: "s1", code_challenge: challengeB64, code_challenge_method: "S256", resource: prm.resource });
r = await req(`${new URL(as.authorization_endpoint!).pathname}?${query}`);
let location = r.headers.get("location") ?? "";
step("authorize →", location);
if (location.startsWith("/consent") || location.includes("/consent?")) {
  const oauthQuery = location.split("?")[1]!;
  // As the consent page does on Allow: bind the agent to the chosen workspace, then post the consent.
  r = await req(`/api/agents/${client.client_id}/workspace`, { method: "POST", headers: { "x-specline-workspace": workspace } });
  step("bind to workspace", `${r.status} ${await r.text()}`);
  if (!r.ok) throw new Error("Binding the agent to the workspace failed.");
  r = await req("/api/auth/oauth2/consent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accept: true, oauth_query: oauthQuery }) });
  const body = await r.json() as { url?: string; redirect_uri?: string };
  location = body.url ?? body.redirect_uri ?? r.headers.get("location") ?? "";
  step("consent →", location);
}
const code = new URL(location).searchParams.get("code")!;

// 5. Token.
const token = await (await fetch(as.token_endpoint!, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: client.client_id, code_verifier: verifier, resource: prm.resource }) })).json() as { access_token: string };
step("token", token.access_token ? "received" : token);

// 6. MCP calls.
let id = 0;
const mcp = async (method: string, params: unknown = {}) => {
  const res = await fetch(BASE + "/mcp", { method: "POST", headers: { authorization: `Bearer ${token.access_token}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) });
  const text = await res.text();
  const json = text.startsWith("{") ? JSON.parse(text) : JSON.parse(text.split("\n").find((l) => l.startsWith("data:"))!.slice(5));
  return json.result ?? json.error ?? json;
};
const call = async (name: string, args: unknown) => { const result = await mcp("tools/call", { name, arguments: args }); return (result.isError ? "ERROR: " : "") + (result.content?.[0]?.text ?? JSON.stringify(result)); };

const init = await mcp("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test-agent", version: "1" } });
step("initialize", init.serverInfo ?? init);
const tools = await mcp("tools/list");
step("tools", tools.tools?.map((t: { name: string }) => t.name) ?? tools);
step("get_guide", (await call("get_guide", {})).split("\n")[0]);
step("list_members", await call("list_members", {}));
// Revises the spec an earlier run left instead of adding another copy: nothing can delete a document over the API.
const earlier = await call("get_document", { document: "account-nicknames", revision: "latest" });
const opened = await call("start_writing", { title: "Account nicknames", summary: "Let people name their accounts.", ...(earlier.startsWith("ERROR") ? {} : { document: "account-nicknames" }) });
step("start_writing", opened);
const slug = opened.match(/Writing (\S+)\./)![1]!;
step("set_outline", await call("set_outline", { document: slug, tabs: [
  { part: "design", title: "Summary", intent: "What nicknames are." },
  { part: "design", title: "Behaviour", intent: "Length and clearing." },
  { part: "instructions", title: "Instructions", intent: "Data and checks." },
] }));
step("write_section", await call("write_section", { document: slug, part: "design", title: "Summary", markdown: "People give each account a short name that shows everywhere instead of the account number." }));
step("write_section", await call("write_section", { document: slug, part: "design", title: "Behaviour", markdown: "A nickname is up to 30 characters. Clearing it shows the account number again." }));
step("write_section", await call("write_section", { document: slug, part: "instructions", title: "Instructions", markdown: "## Data\n\nAdd `account.nickname` (text, nullable, max 30).\n\n## Acceptance checks\n\n- A 31-character nickname is refused." }));
step("finish_writing", await call("finish_writing", { document: slug }));
const started = await call("add_comment", { document: slug, part: "design", section: "behaviour", quote: "up to 30 characters", body: "Is 30 enough for business names?" });
step("add_comment", started);
const threadId = started.match(/Started thread ([0-9a-f-]{36})/)![1]!;
step("add_comment, quote not in section", await call("add_comment", { document: slug, part: "design", section: "behaviour", quote: "up to 40 characters", body: "?" }));
step("add_comment, unknown section", await call("add_comment", { document: slug, part: "design", section: "nope", body: "?" }));
step("reply_to_comment", await call("reply_to_comment", { thread: threadId, body: "Kept 30: it fits the account header on mobile." }));
step("list_comments", await call("list_comments", { document: slug }));
// The same threads over the web app's API, as the person.
const api = async (method: string, path: string, body?: unknown) => { const res = await req(path, { method, headers: { "content-type": "application/json", "x-specline-workspace": workspace }, body: body === undefined ? undefined : JSON.stringify(body) }); return `${res.status} ${await res.text()}`; };
const threads = JSON.parse((await api("GET", `/api/documents/${slug}/threads?revision=latest`)).slice(4)) as Array<{ id: string; outdated: boolean; comments: Array<{ id: string; viaAgent: boolean }> }>;
step("HTTP list threads", threads.map((t) => ({ outdated: t.outdated, comments: t.comments.length, viaAgent: t.comments[0]!.viaAgent })));
const mine = threads.find((t) => t.id === threadId)!;
step("HTTP react", await api("POST", `/api/comments/${mine.comments[0]!.id}/reactions`, { emoji: "👍" }));
step("HTTP resolve", await api("POST", `/api/threads/${mine.id}/resolution`, { resolved: true }));
step("list_comments after resolve", await call("list_comments", { document: slug }));
step("report_progress", await call("report_progress", { document: slug, text: "Writing Behaviour" }));
step("request_review", await call("request_review", { document: slug }));
// The person requests changes with an overall note: it becomes a general thread the agent reads and replies to.
step("HTTP request changes, no note and no comments of mine", await api("POST", `/api/documents/${slug}/decision`, { decision: "changes_requested" }));
step("HTTP request changes with a note", await api("POST", `/api/documents/${slug}/decision`, { decision: "changes_requested", reason: "Say what happens to nicknames in exports." }));
step("get_document after changes requested", (await call("get_document", { document: slug, revision: "latest" })).split("\n").find((l) => l.startsWith("changes requested")) ?? "ERROR: no changes-requested line");
const general = await call("list_comments", { document: slug });
step("list_comments with the general thread", general);
// Earlier runs' general threads stay open (agents cannot resolve them); this run's is the newest.
const generalId = [...general.matchAll(/### Thread ([0-9a-f-]{36}) · open · part: null/g)].at(-1)?.[1];
if (!generalId) throw new Error("The change request did not produce a general thread.");
step("reply_to_comment on the general thread", await call("reply_to_comment", { thread: generalId, body: "Exports now use the nickname; see Behaviour." }));
step("search_documents", await call("search_documents", { query: "nickname" }));
step("get_tree", await call("get_tree", {}));
step("bad input", await call("write_section", { document: slug, part: "design", title: "Overview", markdown: "Not a tab." }));

// Disconnecting the agent stops its token at once.
step("HTTP disconnect agent", await api("DELETE", `/api/agents/${client.client_id}`));
const after = await fetch(BASE + "/mcp", { method: "POST", headers: { authorization: `Bearer ${token.access_token}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "tools/list" }) });
step("MCP after disconnect", `${after.status} ${after.headers.get("www-authenticate")}`);
