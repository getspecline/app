import { type Actor, NotAllowed } from "@specline/contract";
import { and, eq, isNotNull } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { query, schema } from "./db/index.ts";

// Once managed publishing is enabled, an agent must not bypass review by
// dropping the repository or its sources from a replacement document.
export const checkDirectWrite = (actor: Actor) => Effect.gen(function* () {
  if (!actor.viaAgent) return;
  const repos = schema.discoveryRepositories;
  const [managed] = yield* query(db => db.select({ id: repos.id }).from(repos)
    .where(and(eq(repos.workspaceId, actor.workspaceId), isNotNull(repos.integrationBranch))).limit(1));
  if (managed) return yield* new NotAllowed({ reason: "Managed Knowledge requires a reviewed Discovery application." });
});
