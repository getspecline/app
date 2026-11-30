// Invites someone to a workspace: only emails in `members` can create an account.
// Usage: pnpm --filter @specline/core member:add <workspace-slug> <email> "<name>" [admin|member]
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { addMember } from "../members.ts";
import { layer, query, schema } from "./index.ts";

const usage = 'Usage: pnpm --filter @specline/core member:add <workspace-slug> <email> "<name>" [admin|member]';
const [slug, email, name, role = "member"] = process.argv.slice(2);
if (!slug || !email || !name || (role !== "admin" && role !== "member")) {
  console.error(usage);
  process.exit(1);
}

const url = process.env.DATABASE_URL ?? "postgres://specline:specline@localhost:5434/specline";
const invite = Effect.gen(function* () {
  const [workspace] = yield* query((db) => db.select().from(schema.workspaces).where(eq(schema.workspaces.slug, slug)));
  if (!workspace) return null;
  return { workspace, member: yield* addMember(workspace.id, { email, name, role }) };
});
const result = await Effect.runPromise(invite.pipe(Effect.provide(layer(url))));
if (!result) {
  console.error(`There is no workspace "${slug}". Use the address the workspace has in the app's URL.\n${usage}`);
  process.exit(1);
}
console.log(`Invited ${result.member.name} <${result.member.email}> to ${result.workspace.name} as ${result.member.role}. They can now create an account.`);
