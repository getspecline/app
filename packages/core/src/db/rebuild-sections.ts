// Re-derives every revision's sections from its saved Markdown, after a change to how files are split.
// Usage: pnpm --filter @specline/core sections:rebuild
import { parseSpecFile, reviewedSource } from "@specline/markdown";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import * as schema from "./schema.ts";

const url = process.env.DATABASE_URL ?? "postgres://specline:specline@localhost:5434/specline";
const client = new Client({ connectionString: url });
await client.connect();
const db = drizzle(client, { schema });
const revisions = await db.select({ id: schema.revisions.id, source: schema.revisions.source }).from(schema.revisions);
await db.transaction(async (tx) => {
  for (const revision of revisions) {
    const { sections } = parseSpecFile(reviewedSource(revision.source));
    await tx.delete(schema.sections).where(eq(schema.sections.revisionId, revision.id));
    await tx.insert(schema.sections).values(sections.map((s) => ({ ...s, revisionId: revision.id })));
  }
});
await client.end();
console.log(`Rebuilt sections for ${revisions.length} revisions.`);
