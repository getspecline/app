import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { eq } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { testDatabase } from "../test/db.ts";
import { Db, fromPool, query, schema, transaction } from "./index.ts";

const { url } = await testDatabase();
const pool = new Pool({ connectionString: url, max: 2 });
afterAll(() => pool.end());
const run = <A, E>(effect: Effect.Effect<A, E, Db>) => Effect.runPromiseExit(Effect.provideService(effect, Db, fromPool(pool)));

describe("fromPool", () => {
  it("commits a transaction that succeeds", async () => {
    const exit = await run(transaction(query((db) => db.insert(schema.workspaces).values({ slug: "pool-commit", name: "Commit" }))));
    expect(exit._tag).toBe("Success");
    const rows = await pool.query("select 1 from workspaces where slug = 'pool-commit'");
    expect(rows.rowCount).toBe(1);
  });

  it("rolls a failed transaction back", async () => {
    const exit = await run(
      transaction(
        Effect.gen(function* () {
          yield* query((db) => db.insert(schema.workspaces).values({ slug: "pool-rollback", name: "Rollback" }));
          return yield* Effect.fail("nope");
        }),
      ),
    );
    expect(exit).toStrictEqual(Exit.fail("nope"));
    const rows = await pool.query("select 1 from workspaces where slug = 'pool-rollback'");
    expect(rows.rowCount).toBe(0);
  });

  it("serves more concurrent queries than it has connections", async () => {
    const many = Array.from({ length: 20 }, () => run(query((db) => db.select().from(schema.workspaces).where(eq(schema.workspaces.slug, "none")))));
    const exits = await Promise.all(many);
    expect(exits.every((exit) => exit._tag === "Success")).toBe(true);
  });
});
