import * as Alchemy from "alchemy";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";
import Api from "./apps/api/src/worker.ts";

/**
 * specline's infrastructure. Locally (`pnpm dev`) everything runs on this machine: the Worker in a
 * local runtime and Hyperdrive passing through to Postgres in Docker. Neon is added when we deploy.
 */
export default Alchemy.Stack(
  "specline",
  { providers: Cloudflare.providers(), state: Alchemy.localState() },
  Effect.gen(function* () {
    const api = yield* Api;
    return { url: api.url };
  }),
);
