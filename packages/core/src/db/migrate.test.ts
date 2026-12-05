import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "pg";
import { describe, expect, it } from "vitest";
import { emptyDatabase } from "../test/db.ts";
import { MIGRATIONS, SchemaAhead, migrateDatabase } from "./migrate.ts";

const journal = JSON.parse(await readFile(join(MIGRATIONS, "meta/_journal.json"), "utf8")) as { entries: { when: number }[] };

// Created up front: emptyDatabase registers its cleanup with afterAll, which a running test cannot.
const together = await emptyDatabase();
const ahead = await emptyDatabase();

const withClient = async <A>(url: string, use: (client: Client) => Promise<A>) => {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await use(client);
  } finally {
    await client.end();
  }
};

describe("migrateDatabase", () => {
  it("applies each migration once when several servers start together", async () => {
    await Promise.all([migrateDatabase(together), migrateDatabase(together), migrateDatabase(together)]);
    const { rows } = await withClient(together, (c) => c.query("select count(*)::int as n from drizzle.__drizzle_migrations"));
    expect(rows[0].n).toBe(journal.entries.length);
  });

  it("refuses a database migrated by a newer build", async () => {
    await migrateDatabase(ahead);
    const newest = Math.max(...journal.entries.map((e) => e.when));
    await withClient(ahead, (c) => c.query("insert into drizzle.__drizzle_migrations (hash, created_at) values ('from-the-future', $1)", [newest + 1]));
    await expect(migrateDatabase(ahead)).rejects.toBeInstanceOf(SchemaAhead);
  });
});
