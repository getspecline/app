import { Api, type Actor, type Conflict, type InvalidInput, type Me, type NotFound, type StorageUnavailable, WORKSPACE_HEADER } from "@specline/contract";
import {
  agentMembers,
  changeRole,
  connectedAgents,
  createWorkspace,
  decide,
  deleteComment,
  discardWriting,
  disconnectAgent,
  disconnectMemberAgent,
  ensureDemoMember,
  everConnectedAgent,
  FileStorage,
  type FileStore,
  getDocument,
  getFileFor,
  agentActor,
  MAX_FILE_BYTES,
  saveFile,
  getWriting,
  grantAgent,
  inviteMember,
  linkInvites,
  listDocuments, getKnowledge, listKnowledge, moveKnowledge, verifyKnowledge, flagRegression,
  listFeedback,
  listMembers,
  listTeam,
  listNotifications,
  listThreads,
  markAllNotificationsRead,
  markNotificationRead,
  membership,
  membershipsOf,
  removeMember,
  renameAgent,
  renameWorkspace,
  rejectDocument,
  sendFeedback,
  reopenDocument,
  reply,
  requestReview,
  setResolved,
  setReviewers,
  startThread,
  toggleReaction,
  updateFields,
  withdrawReview,
} from "@specline/core";
import { type Database, Db } from "@specline/core/db";
import { oauthClient, user as authUser } from "@specline/core/auth-schema";
import { eq, sql } from "drizzle-orm";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpEffect from "effect/http/HttpEffect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import { requireMcpAuth } from "@better-auth/mcp";
import { type AuthSettings, makeAuth } from "./auth.ts";
import type { Mailer } from "./mailer.ts";
import { type McpAccess, makeMcpHandler } from "./mcp.ts";
import { demoOriginAllowed } from "./origins.ts";
import { verifyUploadToken } from "./upload-token.ts";

/** The demo account: an admin, so it can be asked to review. */
export const DEMO_MEMBER = { email: "demo@specline.local", name: "Demo User", role: "admin" as const };

/** The demo account's password, derived from the auth secret so it cannot be guessed or typed in. */
const demoPassword = async (secret: string) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("specline-demo-user"));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
};

/** "approved", "latest" or a revision number, as the `revision` query parameter carries it. */
const revisionParam = (value: string | undefined) =>
  value === undefined ? undefined : value === "latest" || value === "approved" ? value : Number(value);

/** Runs a core effect against the database from a plain web handler. */
const runWith =
  (db: Database) =>
  <A, E>(effect: Effect.Effect<A, E, Db>) =>
    Effect.runPromise(Effect.provideService(effect, Db, db));

/**
 * What an OAuth access token may do: the members its connection works as, one per workspace it
 * covers. "disconnected" when there are none (the agent was disconnected everywhere, the members
 * removed, or the connection was never given a workspace): its JWT is still valid, but it acts for no one.
 */
const agentAccess = async (db: Database, claims: Record<string, unknown>): Promise<McpAccess | "disconnected" | null> => {
  const userId = typeof claims.sub === "string" ? claims.sub : null;
  if (!userId) return null;
  const clientId = typeof claims.azp === "string" ? claims.azp : typeof claims.client_id === "string" ? claims.client_id : null;
  if (!clientId) return "disconnected";
  const members = await runWith(db)(agentMembers(userId, clientId));
  if (members.length === 0) return "disconnected";
  const [client] = await db.select({ name: oauthClient.name }).from(oauthClient).where(eq(oauthClient.clientId, clientId));
  return { clientId, clientName: client?.name ?? clientId, members };
};

export interface AppDeps {
  db: Database;
  settings: AuthSettings;
  demoSignIn: boolean;
  knowledgeRepos?: Map<string, Map<string, string>> | undefined;
  mailer: Mailer;
  /** The bucket file bytes go to, or null to keep them in Postgres. */
  fileStore: FileStore | null;
}

/** Every route specline serves except static files: the typed API, auth, MCP, files, health. */
export const appRoutes = ({ db, settings, knowledgeRepos, demoSignIn, mailer, fileStore }: AppDeps) => {
  // The demo address has no inbox.
  const auth = makeAuth(db, settings, { send: (mail) => (mail.to === DEMO_MEMBER.email ? Promise.resolve() : mailer.send(mail)) });
  const mcp = makeMcpHandler(db, settings);
  const run = runWith(db);
  /** Runs a core effect that reads or writes file bytes, with the install's bucket. */
  const runFiles = <A, E>(effect: Effect.Effect<A, E, Db>) => run(Effect.provideService(effect, FileStorage, fileStore));

  /** Runs a core effect for the signed-in account behind the current request, in no workspace. */
  const asUser = <A, E>(use: (user: { id: string; name: string; email: string; emailVerified: boolean }, request: HttpServerRequest.HttpServerRequest) => Effect.Effect<A, E, Db>) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const session = yield* Effect.promise(() => auth.api.getSession({ headers: new Headers(request.headers as Record<string, string>) }));
      if (!session) return yield* new HttpApiError.Unauthorized({});
      const { id, name, email, emailVerified } = session.user;
      return yield* use({ id, name, email, emailVerified }, request);
    }).pipe(Effect.provideService(Db, db));

  /**
   * Runs a core effect for the signed-in person in the workspace the request names in its header.
   * No header, an unknown workspace or one the account is not an active member of: Unauthorized.
   */
  const asMember = <A, E>(use: (actor: Actor) => Effect.Effect<A, E, Db>) =>
    asUser((user, request) =>
      Effect.gen(function* () {
        const slug = request.headers[WORKSPACE_HEADER];
        const mine = slug ? yield* membership(user.id, slug) : null;
        if (!mine) return yield* new HttpApiError.Unauthorized({});
        const actor: Actor = { workspaceId: mine.workspace.id, memberId: mine.memberId, name: mine.name, role: mine.role, viaAgent: false, clientName: null };
        return yield* use(actor);
      }),
    );

  const documents = HttpApiBuilder.group(Api, "documents", (handlers) =>
    handlers
      .handle("me", () =>
        asUser((user) => Effect.map(membershipsOf(user.id), (workspaces) => ({ name: user.name, email: user.email, emailVerified: user.emailVerified, workspaces }) satisfies Me)),
      )
      .handle("knowledgeList", () => asMember(listKnowledge))
      .handle("knowledgeGet", ({ params }) => asMember(actor =>
        Effect.map(getKnowledge(actor, params.slug), entry => ({
          ...entry,
          repositories: Object.fromEntries(knowledgeRepos?.get(actor.workspaceId) ?? []),
        })),
      ))
      .handle("knowledgeMove", ({ params, payload }) =>
        asMember(actor => moveKnowledge(actor, params.slug, payload.parentSlug, payload.expectedParentSlug)))
      .handle("knowledgeFlagRegression", ({ params, payload }) =>
        asMember(actor => flagRegression(actor, params.slug, payload.revision, payload.warningId)))
      .handle("knowledgeVerify", ({params,payload}) => asMember(actor=>verifyKnowledge(actor,params.slug,payload.revision,payload.blockId,payload.verified)))
      .handle("list", () => asMember((actor) => listDocuments(actor)))
      .handle("updateFields", ({ params, payload }) => asMember((actor) => updateFields(actor, params.id, payload)))
      .handle("setReviewers", ({ params, payload }) => asMember((actor) => setReviewers(actor, params.id, payload.reviewers)))
      .handle("get", ({ params, query }) =>
        asMember((actor) => getDocument(actor, params.id, { revision: revisionParam(query.revision) })),
      )
      .handle("agents", () =>
        asMember((actor) =>
          Effect.all({ agents: connectedAgents(actor), everConnected: everConnectedAgent(actor) }).pipe(
            Effect.map(({ agents, everConnected }) => ({ mcpUrl: `${settings.baseURL}/mcp`, agents, everConnected })),
          ),
        ),
      )
      .handle("decide", ({ params, payload }) =>
        asMember((actor) => decide(actor, params.id, payload.decision, payload.reason).pipe(Effect.map(({ status }) => ({ status })))),
      )
      .handle("requestReview", ({ params, payload }) =>
        asMember((actor) => requestReview(actor, params.id, payload.reviewers).pipe(Effect.map(({ status }) => ({ status })))),
      )
      .handle("move", ({ params, payload }) =>
        asMember((actor) =>
          Effect.gen(function* () {
            if (payload.move === "withdraw") return { status: (yield* withdrawReview(actor, params.id)).status };
            if (payload.move === "reject") return { status: (yield* rejectDocument(actor, params.id, payload.reason)).status };
            return { status: (yield* reopenDocument(actor, params.id)).status };
          }),
        ),
      )
      .handle("getWriting", ({ params }) => asMember((actor) => getWriting(actor, params.id)))
      .handle("discardWriting", ({ params }) => asMember((actor) => discardWriting(actor, params.id))),
  );

  const comments = HttpApiBuilder.group(Api, "comments", (handlers) =>
    handlers
      .handle("listThreads", ({ params, query }) =>
        asMember((actor) => listThreads(actor, params.id, { revision: revisionParam(query.revision), status: query.status })),
      )
      .handle("startThread", ({ params, payload }) => asMember((actor) => startThread(actor, params.id, payload)))
      .handle("reply", ({ params, payload }) => asMember((actor) => reply(actor, params.id, payload.body)))
      .handle("setResolved", ({ params, payload }) => asMember((actor) => setResolved(actor, params.id, payload.resolved)))
      .handle("toggleReaction", ({ params, payload }) => asMember((actor) => toggleReaction(actor, params.id, payload.emoji)))
      .handle("deleteComment", ({ params }) => asMember((actor) => deleteComment(actor, params.id)))
      .handle("listPeople", () => asMember((actor) => listMembers(actor).pipe(Effect.map((rows) => rows.map((m) => ({ id: m.id, name: m.name })))))),
  );

  const settingsGroup = HttpApiBuilder.group(Api, "settings", (handlers) =>
    handlers
      .handle("listTeam", () => asMember((actor) => listTeam(actor)))
      .handle("inviteMember", ({ payload }) => asMember((actor) => inviteMember(actor, payload, settings)))
      .handle("changeRole", ({ params, payload }) => asMember((actor) => changeRole(actor, params.id, payload.role)))
      .handle("removeMember", ({ params }) => asMember((actor) => removeMember(actor, params.id)))
      .handle("disconnectAgent", ({ params }) => asMember((actor) => disconnectAgent(actor, params.clientId)))
      .handle("renameAgent", ({ params, payload }) => asMember((actor) => renameAgent(actor, params.clientId, payload.name)))
      .handle("grantAgent", ({ params, payload }) =>
        asUser((user) => grantAgent(user.id, params.clientId, payload.all ? { all: true } : { all: false, workspaces: payload.workspaces })),
      )
      .handle("disconnectMemberAgent", ({ params }) => asMember((actor) => disconnectMemberAgent(actor, params.id, params.clientId))),
  );

  const notificationsGroup = HttpApiBuilder.group(Api, "notifications", (handlers) =>
    handlers
      .handle("listNotifications", () => asMember((actor) => listNotifications(actor)))
      .handle("markNotificationRead", ({ params }) => asMember((actor) => markNotificationRead(actor, params.id)))
      .handle("markAllNotificationsRead", () => asMember((actor) => markAllNotificationsRead(actor))),
  );

  const workspacesGroup = HttpApiBuilder.group(Api, "workspaces", (handlers) =>
    handlers
      .handle("createWorkspace", ({ payload }) => asUser((user) => createWorkspace(user, payload.name)))
      .handle("renameWorkspace", ({ payload }) => asMember((actor) => renameWorkspace(actor, payload.name))),
  );

  const feedbackGroup = HttpApiBuilder.group(Api, "feedback", (handlers) =>
    handlers
      .handle("sendFeedback", ({ payload }) => asMember((actor) => sendFeedback(actor, payload)))
      .handle("listFeedback", () => asMember((actor) => listFeedback(actor))),
  );

  // Plain web handlers beside the typed API: Better Auth and the MCP endpoint.
  const webRoute = (method: "GET" | "POST" | "*", path: HttpRouter.PathInput, handle: (request: Request) => Promise<Response>) =>
    HttpRouter.add(method, path, HttpEffect.fromWebHandler(handle));

  const authHandler = (request: Request) => auth.handler(request);

  /**
   * MCP clients register themselves with a loopback redirect (http://localhost:<port>/callback) but
   * often leave out `application_type`. Better Auth then treats them as web clients and refuses plain
   * http. A client whose redirects are all loopback is a native app (RFC 8252), so mark it as one.
   */
  const registerHandler = async (request: Request) => {
    const body = (await request.json().catch(() => null)) as { redirect_uris?: string[]; application_type?: string } | null;
    const loopback = (uri: string) => /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//.test(uri);
    if (body && !body.application_type && body.redirect_uris?.length && body.redirect_uris.every(loopback)) body.application_type = "native";
    return authHandler(new Request(request.url, { method: "POST", headers: request.headers, body: JSON.stringify(body) }));
  };

  /** Signs the visitor in as the demo member, creating the member and account the first time. */
  const demoHandler = async (request: Request) => {
    if (!demoSignIn) return Response.json({ message: "Demo sign-in is turned off." }, { status: 404 });
    // Another site must not sign its visitors in here; a request without an Origin (curl, scripts) may.
    if (!demoOriginAllowed(request.headers.get("origin"), settings.baseURL)) {
      return Response.json({ message: "Sign in as the demo user from this site." }, { status: 403 });
    }
    await run(ensureDemoMember(DEMO_MEMBER));
    const body = { email: DEMO_MEMBER.email, password: await demoPassword(settings.secret) };
    const signedIn = await auth.api.signInEmail({ body, headers: request.headers, asResponse: true });
    const response = signedIn.ok ? signedIn : await auth.api.signUpEmail({ body: { ...body, name: DEMO_MEMBER.name }, headers: request.headers, asResponse: true });
    // The demo address, its invite and the account's password are the server's own, so it vouches for
    // the address: mark it verified and link the invite here, as following a mailed link would.
    if (response.ok) {
      const { user } = (await response.clone().json()) as { user: { id: string } };
      await db.update(authUser).set({ emailVerified: true }).where(eq(authUser.id, user.id));
      await run(linkInvites(user.id, DEMO_MEMBER.email));
    }
    return response;
  };

  /**
   * A file a spec embeds. Members of its workspace only: an `<img>` sends no workspace header, so the
   * file's own workspace decides. SVGs are sandboxed so opening one directly cannot run scripts.
   */
  const fileHandler = async (request: Request) => {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return new Response("Sign in to see this file.", { status: 401 });
    const id = new URL(request.url).pathname.split("/").pop() ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
    const exit = await runFiles(Effect.exit(getFileFor(session.user.id, id)));
    if (exit._tag === "Failure") {
      const failure = exit.cause.reasons.find((r) => r._tag === "Fail");
      const error = failure && "error" in failure ? (failure.error as NotFound | StorageUnavailable) : null;
      if (error?._tag === "StorageUnavailable") return new Response("Could not load this file, try again.", { status: 503 });
      if (error?._tag === "NotFound") return new Response("Not found", { status: 404 });
      throw Cause.squash(exit.cause);
    }
    const file = exit.value;
    return new Response(new Uint8Array(file.bytes), {
      headers: {
        "content-type": file.contentType,
        "cache-control": "private, max-age=31536000, immutable",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
        "content-disposition": `inline; filename="${file.filename.replace(/"/g, "")}"`,
      },
    });
  };

  /**
   * A file an agent sends to the link `upload_asset` gave it. The signed token is the only credential:
   * it names the workspace, the member, the file's name and the id it gets. Answers the Markdown to embed.
   */
  const uploadHandler = async (request: Request) => {
    const plain = (message: string, status: number) => new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
    const notValid = () => plain("This upload link is not valid.", 403);
    const tooBig = () => plain("Files can be at most 5 MB.", 413);
    const verified = verifyUploadToken(settings.secret, new URL(request.url).pathname.split("/").pop() ?? "", Date.now());
    if ("invalid" in verified) return notValid();
    if ("expired" in verified) return plain("This upload link expired. Call upload_asset again.", 410);
    const token = verified.ok;
    if (Number(request.headers.get("content-length") ?? 0) > MAX_FILE_BYTES) return tooBig();
    // Count what arrives, whatever content-length claimed, and stop at the limit.
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (request.body) {
      const reader = request.body.getReader();
      for (let read = await reader.read(); !read.done; read = await reader.read()) {
        size += read.value.byteLength;
        if (size > MAX_FILE_BYTES) {
          await reader.cancel();
          return tooBig();
        }
        chunks.push(read.value);
      }
    }
    const bytes = new Uint8Array(size);
    chunks.reduce((offset, chunk) => (bytes.set(chunk, offset), offset + chunk.byteLength), 0);
    const exit = await runFiles(Effect.exit(Effect.flatMap(agentActor(token.w, token.m), (actor) => saveFile(actor, { id: token.f, filename: token.n, bytes }))));
    if (exit._tag === "Success") {
      return new Response(`![${token.a}](${exit.value.url} "Caption shown under the image")\n`, {
        status: 201,
        headers: { "content-type": "text/markdown; charset=utf-8" },
      });
    }
    const failure = exit.cause.reasons.find((r) => r._tag === "Fail");
    const error = failure && "error" in failure ? (failure.error as NotFound | InvalidInput | Conflict | StorageUnavailable) : null;
    if (error?._tag === "NotFound") return notValid();
    if (error?._tag === "StorageUnavailable") return plain("Could not store the file, try again.", 503);
    if (error?._tag === "InvalidInput") return plain(error.reason, 400);
    if (error?._tag === "Conflict") return plain(error.reason, 409);
    throw Cause.squash(exit.cause);
  };

  /** An MCP request from an agent, answered for the members its connection works as. */
  const mcpHandler = requireMcpAuth(
    auth,
    async (req, claims) => {
      const access = await agentAccess(db, claims as Record<string, unknown>);
      if (access === "disconnected") {
        // Ask the client to sign in again, as for an expired token.
        return Response.json(
          { jsonrpc: "2.0", error: { code: -32000, message: "This agent was disconnected. Connect it again to continue." }, id: null },
          {
            status: 401,
            headers: {
              "www-authenticate": `Bearer error="invalid_token", error_description="The agent was disconnected", resource_metadata="${settings.baseURL}/.well-known/oauth-protected-resource/mcp"`,
            },
          },
        );
      }
      if (!access) return new Response("This token does not belong to a workspace member.", { status: 403 });
      return mcp.fetch(req, { authInfo: { token: "", clientId: access.clientId, scopes: [], extra: { access } } });
    },
    { resource: `${settings.baseURL}/mcp` },
  );

  const web = Layer.mergeAll(
    webRoute("GET", "/files/*", fileHandler),
    // An upload link carries its token in the path; keep it out of the request log.
    HttpRouter.add("PUT", "/uploads/:token", HttpEffect.fromWebHandler(uploadHandler), { redactedParams: ["token"] }),
    // What the sign-in page offers besides email and password.
    webRoute("GET", "/api/sign-in-methods", async () => Response.json({ demo: demoSignIn, google: settings.google !== null })),
    webRoute("POST", "/api/demo/sign-in", demoHandler),
    webRoute("POST", "/api/auth/oauth2/register", registerHandler),
    // The reset link carries its token in the path; keep it out of the request log.
    HttpRouter.add("GET", "/api/auth/reset-password/:token", HttpEffect.fromWebHandler(authHandler), { redactedParams: ["token"] }),
    webRoute("*", "/api/auth/*", authHandler),
    // MCP clients look for discovery documents at the root. The plugin serves protected-resource
    // metadata there itself; authorization-server metadata lives under /api/auth.
    webRoute("GET", "/.well-known/*", (request) => {
      const target = new URL(request.url);
      const [, , name] = target.pathname.split("/");
      if (name !== "oauth-protected-resource") target.pathname = `/api/auth/.well-known/${name}`;
      return authHandler(new Request(target, request));
    }),
    webRoute("*", "/mcp", mcpHandler),
  );

  /** Up when the database answers; load balancers and `docker` health checks poll it. */
  const health = HttpRouter.add(
    "GET",
    "/healthz",
    Effect.tryPromise(() => db.execute(sql`select 1`)).pipe(
      Effect.as(HttpServerResponse.text("ok")),
      Effect.orElseSucceed(() => HttpServerResponse.text("database unreachable", { status: 503 })),
    ),
  );

  return HttpApiBuilder.layer(Api).pipe(
    Layer.provide([documents, comments, settingsGroup, notificationsGroup, workspacesGroup, feedbackGroup]),
    Layer.merge(web),
    Layer.merge(health),
  );
};
