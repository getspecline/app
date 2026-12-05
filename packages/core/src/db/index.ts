import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import { Client, Pool } from "pg";
import * as schema from "./schema.ts";

export { schema };

/** A database or an open transaction; core code does not care which. */
export type Database = PgDatabase<NodePgQueryResultHKT, typeof schema>;

export class Db extends Context.Service<Db, Database>()("specline/Db") {}

/** One connection for the lifetime of the scope, for tests and scripts. */
export const layer = (connectionString: string): Layer.Layer<Db> =>
  Layer.effect(
    Db,
    Effect.acquireRelease(
      Effect.promise(async () => {
        const client = new Client({ connectionString });
        await client.connect();
        return client;
      }),
      (client) => Effect.promise(() => client.end()),
    ).pipe(Effect.map((client) => drizzle(client, { schema }) as Database)),
  );

/**
 * A database over a pool, for a long-running server: each query borrows a connection and a
 * transaction holds one until it ends. Build it once and share it.
 */
export const fromPool = (pool: Pool): Database => drizzle(pool, { schema }) as Database;

/** Runs one query. Database failures are treated as defects: they are bugs or outages, not outcomes. */
export const query = <A>(run: (db: Database) => Promise<A>): Effect.Effect<A, never, Db> =>
  Effect.flatMap(Db, (db) => Effect.promise(() => run(db)));

class Rollback {
  constructor(readonly exit: Exit.Exit<unknown, unknown>) {}
}

/** Runs the effect inside one transaction. A failure rolls everything back and is passed on unchanged. */
export const transaction = <A, E>(effect: Effect.Effect<A, E, Db>): Effect.Effect<A, E, Db> =>
  Effect.flatMap(Db, (db) =>
    Effect.flatten(
      Effect.promise(async (): Promise<Effect.Effect<A, E>> => {
        try {
          const value = await db.transaction(async (tx) => {
            const exit = await Effect.runPromiseExit(Effect.provideService(effect, Db, tx as Database));
            if (Exit.isFailure(exit)) throw new Rollback(exit);
            return exit.value;
          });
          return Effect.succeed(value);
        } catch (error) {
          if (error instanceof Rollback) return error.exit as Exit.Exit<A, E>;
          throw error;
        }
      }),
    ),
  );
