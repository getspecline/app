import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

export const MIGRATIONS = fileURLToPath(new URL("../../migrations", import.meta.url));

/** Any fixed number: the advisory lock only specline's migrator takes. */
const MIGRATION_LOCK = 7_316_411;

/** The database was migrated by a newer specline than this one. */
export class SchemaAhead extends Error {}

/**
 * Brings the database up to this build's migrations. Several servers may start at once: they queue
 * on an advisory lock and only the first one has anything to apply. Refuses a database that a newer
 * build has migrated, since this build would not know its schema.
 */
export async function migrateDatabase(connectionString: string, folder = MIGRATIONS) {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    const { rows } = await client.query<{ locked: boolean }>("select pg_try_advisory_lock($1) as locked", [MIGRATION_LOCK]);
    if (!rows[0]?.locked) {
      console.log("Waiting for another specline to finish migrating…");
      await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK]);
    }
    await refuseNewerSchema(client, folder);
    await migrate(drizzle(client), { migrationsFolder: folder });
  } finally {
    // Ending the session releases the lock.
    await client.end();
  }
}

async function refuseNewerSchema(client: Client, folder: string) {
  const journal = JSON.parse(await readFile(join(folder, "meta/_journal.json"), "utf8")) as { entries: { when: number; tag: string }[] };
  const known = journal.entries.reduce<(typeof journal.entries)[number] | undefined>((newest, e) => (newest && newest.when >= e.when ? newest : e), undefined);
  // drizzle's default migrations table: migrate() is not given migrationsSchema or migrationsTable.
  // Two queries: Postgres resolves table names before running anything, so one query would fail on a fresh database.
  const { rows: tables } = await client.query<{ exists: boolean }>("select to_regclass('drizzle.__drizzle_migrations') is not null as exists");
  if (!known || !tables[0]?.exists) return;
  const { rows } = await client.query<{ latest: string | null }>("select max(created_at)::text as latest from drizzle.__drizzle_migrations");
  const latest = rows[0]?.latest ? Number(rows[0].latest) : null;
  if (latest !== null && latest > known.when) {
    throw new SchemaAhead(
      `The database was migrated by a newer specline (a migration from ${new Date(latest).toISOString()}). ` +
        `This build knows migrations up to ${known.tag}. Run that newer version, or restore the backup taken before the upgrade.`,
    );
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL ?? "postgres://specline:specline@localhost:5434/specline";
  await migrateDatabase(url, process.env.MIGRATIONS_DIR ?? MIGRATIONS);
  console.log("Migrations applied.");
}
