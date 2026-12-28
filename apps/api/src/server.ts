import { createServer } from "node:http";
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { s3FileStore } from "@specline/core";
import { fromPool } from "@specline/core/db";
import { migrateDatabase } from "@specline/core/migrate";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStaticServer from "effect/http/HttpStaticServer";
import { Pool } from "pg";
import { appRoutes } from "./app.ts";
import type { ServerConfig } from "./config.ts";
import type { Mailer } from "./mailer.ts";

/**
 * The built web client, with index.html for client-side routes. An unknown /api path is a 404, not the
 * app: the fallback answers any extensionless GET that accepts HTML, and the app's other paths
 * (/mcp, /files, /uploads, /.well-known, /healthz) have routes of their own.
 */
const webApp = (root: string) =>
  Layer.mergeAll(HttpStaticServer.layer({ root, spa: true }), HttpRouter.add("*", "/api/*", HttpServerResponse.empty({ status: 404 })));

/**
 * specline as a server: migrate, then serve the app and the built web client on one port. On
 * shutdown, requests in flight get up to ten seconds, then the pool closes.
 */
export const serverLayer = (config: ServerConfig, mailer: Mailer) =>
  Layer.unwrap(
    Effect.gen(function* () {
      yield* Effect.tryPromise(() => migrateDatabase(config.databaseUrl, config.migrationsDir));
      const pool = yield* Effect.acquireRelease(
        Effect.sync(() => new Pool({ connectionString: config.databaseUrl })),
        (pool) => Effect.promise(() => pool.end()),
      );
      // An idle connection Postgres drops (restart, pg_terminate_backend) emits 'error'; unhandled, it kills Node.
      pool.on("error", (error) => console.error("database connection lost:", error.message));
      const fileStore = config.storage ? s3FileStore(config.storage) : null;
      const routes = appRoutes({ db: fromPool(pool), settings: config.auth, knowledgeRepos: config.knowledgeRepos, demoSignIn: config.demoSignIn, mailer, fileStore });
      // An upload link's token carries the file name and alt text: well over the default 100 characters.
      return HttpRouter.serve(Layer.mergeAll(routes, webApp(config.webDir)), { routerConfig: { maxParamLength: 4096 } }).pipe(
        Layer.provide(NodeHttpServer.layer(createServer, { port: config.port, gracefulShutdownTimeout: "10 seconds" })),
      );
    }),
  );
