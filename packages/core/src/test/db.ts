import * as Effect from "effect/Effect";
import { Client } from "pg";
import { afterAll } from "vitest";
import { Db, layer } from "../db/index.ts";
import { migrateDatabase } from "../db/migrate.ts";

const ADMIN_URL = process.env.TEST_DATABASE_URL ?? "postgres://specline:specline@localhost:5434/specline";

/** A fresh database with no tables, dropped when the test file finishes. Returns its URL. */
export async function emptyDatabase() {
  const name = `specline_test_${Math.random().toString(36).slice(2, 10)}`;
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`create database ${name}`);

  afterAll(async () => {
    await admin.query(`drop database if exists ${name} with (force)`);
    await admin.end();
  });

  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  return url.toString();
}

/**
 * A fresh, migrated database for one test file, dropped when the file finishes. Real Postgres,
 * no mocks. Returns a runner that executes an effect against it.
 */
export async function testDatabase() {
  const url = await emptyDatabase();
  await migrateDatabase(url);

  const dbLayer = layer(url);
  return {
    url,
    run: <A, E>(effect: Effect.Effect<A, E, Db>) => Effect.runPromise(Effect.provide(effect, dbLayer)),
    exit: <A, E>(effect: Effect.Effect<A, E, Db>) => Effect.runPromiseExit(Effect.provide(effect, dbLayer)),
  };
}
