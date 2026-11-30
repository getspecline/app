import * as Cloudflare from "@alchemy.run/cloudflare";
import { Api, type Actor, type Me, WORKSPACE_HEADER } from "@specline/contract";
import {
  agentMember,
  bindAgent,
  changeRole,
  connectedAgents,
  createWorkspace,
  decide,
  deleteComment,
  disconnectAgent,
  disconnectMemberAgent,
  ensureDemoMember,
  everConnectedAgent,
  getDocument,
  getFileFor,
  inviteMember,
  linkInvites,
  listDocuments,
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
  recordAgentUse,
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
import { type Database, Db, layer as dbLayer, schema } from "@specline/core/db";
import { oauthClient } from "@specline/core/auth-schema";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Redacted from "effect/Redacted";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as Etag from "effect/http/Etag";
import * as HttpEffect from "effect/http/HttpEffect";
import * as HttpPlatform from "effect/http/HttpPlatform";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import { Client } from "pg";
import { requireMcpAuth } from "@better-auth/mcp";
import { type AuthSettings, makeAuth } from "./auth.ts";
import { Database as DatabaseConnection } from "./database.ts";
import { makeMcpHandler } from "./mcp.ts";
import { demoOriginAllowed, trustUnverifiedEmails } from "./origins.ts";

/** The Worker serves no files itself (the asset layer does), so file responses are stubbed. */
const HttpPlatformStub = Layer.succeed(HttpPlatform.HttpPlatform, {
  platform: "web",
  compression: { algorithms: new Set<HttpPlatform.CompressionAlgorithm>(), compressResponse: (response) => Effect.succeed(response) },
  fileResponse: () => Effect.die("HttpPlatform.fileResponse not supported"),
  fileWebResponse: () => Effect.die("HttpPlatform.fileWebResponse not supported"),
});

/** Opens one database connection for the duration of a plain web handler. */
const withConnection = async <A>(url: string, use: (db: Database) => Promise<A>): Promise<A> => {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await use(drizzle(client, { schema }) as unknown as Database);
  } finally {
    await client.end();
  }
};

/**
 * Like withConnection, but for handlers that stream: MCP answers with a stream and runs the tool while
 * it writes, so the connection stays open until the response body has been fully sent.
 */
const withStreamingConnection = async (url: string, use: (db: Database) => Promise<Response>): Promise<Response> => {
  const client = new Client({ connectionString: url });
  await client.connect();
  let response: Response;
  try {
    response = await use(drizzle(client, { schema }) as unknown as Database);
  } catch (error) {
    await client.end();
    throw error;
  }
  if (!response.body) {
    await client.end();
    return response;
  }
  const { readable, writable } = new TransformStream();
  void response.body.pipeTo(writable).finally(() => client.end());
  return new Response(readable, response);
};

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

/**
 * The member behind an OAuth access token, acting as an agent: the one its connection is bound to,
 * in that member's workspace. "disconnected" when there is no such member (the agent was disconnected,
 * the member removed, or the connection was never bound): its JWT is still valid, but it acts for no one. Also
 * notes when the agent was last used, for Settings.
 */
const agentActor = async (db: Database, claims: Record<string, unknown>): Promise<Actor | "disconnected" | null> => {
  const run = <A, E>(effect: Effect.Effect<A, E, Db>) => Effect.runPromise(Effect.provideService(effect, Db, db));
  const userId = typeof claims.sub === "string" ? claims.sub : null;
  if (!userId) return null;
  const clientId = typeof claims.azp === "string" ? claims.azp : typeof claims.client_id === "string" ? claims.client_id : null;
  if (!clientId) return "disconnected";
  const member = await run(agentMember(userId, clientId));
  if (!member) return "disconnected";
  const [client] = await db.select({ name: oauthClient.name }).from(oauthClient).where(eq(oauthClient.clientId, clientId));
  const actor: Actor = { ...member, viaAgent: true, clientName: client?.name ?? clientId };
  // Throttled in core: written at most once a minute per agent.
  await run(recordAgentUse(actor, clientId));
  return actor;
};

export default Cloudflare.Worker(
  "Api",
  Effect.gen(function* () {
    // `pnpm dev` listens on 1337. Under portless (`pnpm dev:named`) the port comes from PORT, and must be
    // exactly that one: portless routes the named address to it.
    const port = yield* Config.option(Config.Port("PORT"));
    return {
      main: import.meta.url,
      assets: { directory: "apps/web/dist", notFoundHandling: "single-page-application", runWorkerFirst: ["/api/*", "/mcp", "/.well-known/*", "/files/*"] },
      ...(Option.isSome(port) ? { dev: { port: port.value, strictPort: true } } : {}),
    } as const;
  }),
  Effect.gen(function* () {
    const hyperdrive = yield* Cloudflare.Hyperdrive.Connect(DatabaseConnection);
    // Under portless, the address it serves (e.g. https://specline.localhost) wins over BASE_URL in .env.
    const baseURL = yield* Config.String("PORTLESS_URL").pipe(Config.orElse(() => Config.String("BASE_URL")), Config.withDefault("http://localhost:1337"));
    const settings: AuthSettings = {
      baseURL,
      secret: Redacted.value(yield* Config.Redacted("BETTER_AUTH_SECRET")),
      // Local only: links invites to accounts whose email is not verified. Off unless set, and ignored off localhost.
      trustUnverifiedEmails: trustUnverifiedEmails(yield* Config.Boolean("TRUST_UNVERIFIED_EMAILS").pipe(Config.withDefault(false)), baseURL),
    };
    const databaseUrl = hyperdrive.connectionString.pipe(Effect.map(Redacted.value));
    // One-click sign-in as a demo member. Local and demo deployments only; off unless set.
    const demoSignIn = yield* Config.Boolean("DEMO_SIGN_IN").pipe(Config.withDefault(false));

    /** Runs a core effect for the signed-in account behind the current request, in no workspace. */
    const asUser = <A, E>(use: (user: { id: string; name: string; email: string }, request: HttpServerRequest.HttpServerRequest) => Effect.Effect<A, E, Db>) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const url = yield* databaseUrl;
        return yield* Effect.gen(function* () {
          const db = yield* Db;
          const session = yield* Effect.promise(() => makeAuth(db, settings).api.getSession({ headers: new Headers(request.headers as Record<string, string>) }));
          if (!session) return yield* new HttpApiError.Unauthorized({});
          const { id, name, email } = session.user;
          return yield* use({ id, name, email }, request);
        }).pipe(Effect.provide(dbLayer(url)));
      });

    /**
     * Runs a core effect for the signed-in person in the workspace the request names in its header.
     * No header, an unknown workspace or one the account is not an active member of: Unauthorized.
     */
    const asMember = <A, E>(use: (actor: Actor, account: { userId: string }) => Effect.Effect<A, E, Db>) =>
      asUser((user, request) =>
        Effect.gen(function* () {
          const slug = request.headers[WORKSPACE_HEADER];
          const mine = slug ? yield* membership(user.id, slug) : null;
          if (!mine) return yield* new HttpApiError.Unauthorized({});
          const actor: Actor = { workspaceId: mine.workspace.id, memberId: mine.memberId, name: mine.name, role: mine.role, viaAgent: false, clientName: null };
          return yield* use(actor, { userId: user.id });
        }),
      );

    const documents = HttpApiBuilder.group(Api, "documents", (handlers) =>
      handlers
        .handle("me", () =>
          asUser((user) => Effect.map(membershipsOf(user.id), (workspaces) => ({ name: user.name, email: user.email, workspaces }) satisfies Me)),
        )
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
        ),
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
        .handle("bindAgent", ({ params }) => asMember((actor, { userId }) => bindAgent(actor, userId, params.clientId)))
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
    const webRoute = (method: "GET" | "POST" | "*", path: HttpRouter.PathInput, handle: (request: Request, url: string) => Promise<Response>) =>
      HttpRouter.add(
        method,
        path,
        Effect.flatMap(databaseUrl, (url) => HttpEffect.fromWebHandler((request) => handle(request, url))),
      );

    const authHandler = (request: Request, url: string) => withConnection(url, (db) => makeAuth(db, settings).handler(request));

    /**
     * MCP clients register themselves with a loopback redirect (http://localhost:<port>/callback) but
     * often leave out `application_type`. Better Auth then treats them as web clients and refuses plain
     * http. A client whose redirects are all loopback is a native app (RFC 8252), so mark it as one.
     */
    const registerHandler = async (request: Request, url: string) => {
      const body = (await request.json().catch(() => null)) as { redirect_uris?: string[]; application_type?: string } | null;
      const loopback = (uri: string) => /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//.test(uri);
      if (body && !body.application_type && body.redirect_uris?.length && body.redirect_uris.every(loopback)) body.application_type = "native";
      return authHandler(new Request(request.url, { method: "POST", headers: request.headers, body: JSON.stringify(body) }), url);
    };

    /** Signs the visitor in as the demo member, creating the member and account the first time. */
    const demoHandler = (request: Request, url: string) =>
      withConnection(url, async (db) => {
        if (!demoSignIn) return Response.json({ message: "Demo sign-in is turned off." }, { status: 404 });
        // Another site must not sign its visitors in here; a request without an Origin (curl, scripts) may.
        if (!demoOriginAllowed(request.headers.get("origin"), settings.baseURL)) {
          return Response.json({ message: "Sign in as the demo user from this site." }, { status: 403 });
        }
        const run = <A, E>(effect: Effect.Effect<A, E, Db>) => Effect.runPromise(Effect.provideService(effect, Db, db));
        await run(ensureDemoMember(DEMO_MEMBER));
        const auth = makeAuth(db, settings);
        const body = { email: DEMO_MEMBER.email, password: await demoPassword(settings.secret) };
        const signedIn = await auth.api.signInEmail({ body, headers: request.headers, asResponse: true });
        const response = signedIn.ok ? signedIn : await auth.api.signUpEmail({ body: { ...body, name: DEMO_MEMBER.name }, headers: request.headers, asResponse: true });
        // The demo email is never verified, so sign-up links its invite only when unverified emails are
        // trusted. The demo invite and the account's password are the server's own: link it here.
        if (response.ok) {
          const { user } = (await response.clone().json()) as { user: { id: string } };
          await run(linkInvites(user.id, DEMO_MEMBER.email));
        }
        return response;
      });

    /**
     * A file a spec embeds. Members of its workspace only: an `<img>` sends no workspace header, so the
     * file's own workspace decides. SVGs are sandboxed so opening one directly cannot run scripts.
     */
    const fileHandler = (request: Request, url: string) =>
      withConnection(url, async (db) => {
        const session = await makeAuth(db, settings).api.getSession({ headers: request.headers });
        if (!session) return new Response("Sign in to see this file.", { status: 401 });
        const id = new URL(request.url).pathname.split("/").pop() ?? "";
        if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
        const exit = await Effect.runPromiseExit(Effect.provideService(getFileFor(session.user.id, id), Db, db));
        if (exit._tag === "Failure") return new Response("Not found", { status: 404 });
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
      });

    const web = Layer.mergeAll(
      webRoute("GET", "/files/*", fileHandler),
      webRoute("GET", "/api/demo", async () => Response.json({ enabled: demoSignIn })),
      webRoute("POST", "/api/demo/sign-in", demoHandler),
      webRoute("POST", "/api/auth/oauth2/register", registerHandler),
      webRoute("*", "/api/auth/*", authHandler),
      // MCP clients look for discovery documents at the root. The plugin serves protected-resource
      // metadata there itself; authorization-server metadata lives under /api/auth.
      webRoute("GET", "/.well-known/*", (request, url) => {
        const target = new URL(request.url);
        const [, , name] = target.pathname.split("/");
        if (name !== "oauth-protected-resource") target.pathname = `/api/auth/.well-known/${name}`;
        return authHandler(new Request(target, request), url);
      }),
      webRoute("*", "/mcp", (request, url) =>
        withStreamingConnection(url, async (db) => {
          const auth = makeAuth(db, settings);
          return requireMcpAuth(auth, async (req, claims) => {
            const actor = await agentActor(db, claims as Record<string, unknown>);
            if (actor === "disconnected") {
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
            if (!actor) return new Response("This token does not belong to a workspace member.", { status: 403 });
            return makeMcpHandler(db).fetch(req, { authInfo: { token: "", clientId: actor.clientName ?? "", scopes: [], extra: { actor } } });
          }, { resource: `${settings.baseURL}/mcp` })(request);
        }),
      ),
    );

    return {
      fetch: HttpApiBuilder.layer(Api).pipe(
        Layer.provide([documents, comments, settingsGroup, notificationsGroup, workspacesGroup, feedbackGroup]),
        Layer.merge(web),
        Layer.provide([Etag.layer, HttpPlatformStub, Path.layer]),
        HttpRouter.toHttpEffect,
      ),
    };
  }).pipe(Effect.provide(Cloudflare.Hyperdrive.ConnectBinding)),
);
