// Fills one workspace with the showcase documents in packages/core/demo, written, reviewed and
// commented on by its members through the core functions. Running it again adds nothing.
// Usage: pnpm --filter @specline/core demo:seed <workspace-slug>
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { seedDemo } from "./demo.ts";
import { layer, query, schema } from "./index.ts";

const usage = "Usage: pnpm --filter @specline/core demo:seed <workspace-slug>";
const [slug] = process.argv.slice(2);
if (!slug) {
  console.error(usage);
  process.exit(1);
}

const url = process.env.DATABASE_URL ?? "postgres://specline:specline@localhost:5434/specline";
const seed = Effect.gen(function* () {
  const [workspace] = yield* query((db) => db.select().from(schema.workspaces).where(eq(schema.workspaces.slug, slug)));
  if (!workspace) return null;
  return { workspace, result: yield* seedDemo(workspace.id, (line) => console.log(line)) };
});

const outcome = await Effect.runPromise(seed.pipe(Effect.provide(layer(url)))).catch((error: unknown) => {
  console.error(`Seeding stopped: ${error instanceof Error ? error.message : String(error)}\nDocuments created before this one are kept; run it again to continue.`);
  process.exit(1);
});
if (!outcome) {
  console.error(`There is no workspace "${slug}". Use the address the workspace has in the app's URL.\n${usage}`);
  process.exit(1);
}
const { workspace, result } = outcome;
if (result.kind === "no-admin") {
  console.error(`${workspace.name} has no active admin to own the documents. Add one with member:add first.`);
  process.exit(1);
}
if (result.invited.length > 0) console.log(`Invited ${result.invited.join(" and ")} as fictional teammates.`);
console.log(
  `Seeded ${workspace.name} as ${result.admin}, with ${result.teammates.join(" and ")}: ${result.created.length} created, ${result.skipped.length} skipped.`,
);
