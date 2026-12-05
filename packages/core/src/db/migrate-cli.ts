// `db:migrate`: applies the migrations to DATABASE_URL. Its own file so the bundled server never runs it.
import { MIGRATIONS, migrateDatabase } from "./migrate.ts";

const url = process.env.DATABASE_URL ?? "postgres://specline:specline@localhost:5434/specline";
await migrateDatabase(url, process.env.MIGRATIONS_DIR ?? MIGRATIONS);
console.log("Migrations applied.");
