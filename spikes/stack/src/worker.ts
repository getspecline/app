import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Redacted from "effect/Redacted";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as Etag from "effect/http/Etag";
import * as HttpEffect from "effect/http/HttpEffect";
import * as HttpPlatform from "effect/http/HttpPlatform";
import * as HttpRouter from "effect/http/HttpRouter";
import { Client } from "pg";
import { Api } from "./api.ts";
import { Database } from "./db.ts";

/** The Worker serves no files itself (static assets come from the asset layer), so file responses are stubbed. */
const HttpPlatformStub = Layer.succeed(HttpPlatform.HttpPlatform, {
  platform: "web",
  compression: { algorithms: new Set<HttpPlatform.CompressionAlgorithm>(), compressResponse: (response) => Effect.succeed(response) },
  fileResponse: () => Effect.die("HttpPlatform.fileResponse not supported"),
  fileWebResponse: () => Effect.die("HttpPlatform.fileWebResponse not supported"),
});

export default Cloudflare.Worker(
  "Api",
  { main: import.meta.url },
  Effect.gen(function* () {
    const hyperdrive = yield* Cloudflare.Hyperdrive.Connect(Database);

    const system = HttpApiBuilder.group(Api, "system", (handlers) =>
      handlers
        .handle("health", () =>
          Effect.gen(function* () {
            const url = Redacted.value(yield* hyperdrive.connectionString);
            const row = yield* Effect.acquireUseRelease(
              Effect.promise(async () => {
                const client = new Client({ connectionString: url });
                await client.connect();
                return client;
              }),
              (client) => Effect.promise(() => client.query<{ version: string; now: Date }>("select version(), now()")),
              (client) => Effect.promise(() => client.end()),
            );
            const first = row.rows[0]!;
            return { database: first.version.split(" ").slice(0, 2).join(" "), now: first.now.toISOString() };
          }).pipe(Effect.orDie),
        )
        .handle("echo", ({ payload }) => Effect.succeed({ text: payload.text })),
    );

    // A plain web handler mounted beside the typed API: how Better Auth and the MCP handler plug in.
    const raw = HttpRouter.add("GET", "/raw/*", HttpEffect.fromWebHandler(async (request) => new Response(`raw handler saw ${new URL(request.url).pathname}`)));

    return {
      fetch: HttpApiBuilder.layer(Api).pipe(
        Layer.provide(system),
        Layer.merge(raw),
        Layer.provide([Etag.layer, HttpPlatformStub, Path.layer]),
        HttpRouter.toHttpEffect,
      ),
    };
  }).pipe(Effect.provide(Cloudflare.Hyperdrive.ConnectBinding)),
);
