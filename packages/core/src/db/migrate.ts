import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

export const MIGRATIONS = fileURLToPath(new URL("../../migrations", import.meta.url));

export async function migrateDatabase(connectionString: string) {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS });
  } finally {
    await client.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL ?? "postgres://specline:specline@localhost:5434/specline";
  await migrateDatabase(url);
  console.log("Migrations applied.");
}
