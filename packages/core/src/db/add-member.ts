// Invites someone to the workspace: only emails in `members` can create an account.
// Usage: pnpm --filter @specline/core member:add <email> "<name>" [admin|member]
import * as Effect from "effect/Effect";
import { addMember } from "../members.ts";
import { layer } from "./index.ts";

const [email, name, role = "member"] = process.argv.slice(2);
if (!email || !name || (role !== "admin" && role !== "member")) {
  console.error('Usage: pnpm --filter @specline/core member:add <email> "<name>" [admin|member]');
  process.exit(1);
}

const url = process.env.DATABASE_URL ?? "postgres://specline:specline@localhost:5434/specline";
const member = await Effect.runPromise(addMember({ email, name, role }).pipe(Effect.provide(layer(url))));
console.log(`Invited ${member.name} <${member.email}> as ${member.role}. They can now create an account.`);
