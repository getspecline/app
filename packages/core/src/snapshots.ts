import { createHash } from "node:crypto";
import { and, eq, max } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { Conflict, NotFound } from "@specline/contract";
import { query, schema } from "./db/index.ts";

const { entries, workspaces } = schema;

// PostgreSQL JSONB can return keys in a different order. Array order is meaningful.
export const contentHash = (value: unknown) =>
  createHash("sha256")
    .update(
      JSON.stringify(value, (_, v) =>
        v && typeof v === "object" && !Array.isArray(v)
          ? Object.fromEntries(
              Object.keys(v)
                .sort()
                .map((k) => [k, v[k]]),
            )
          : v,
      ),
    )
    .digest("hex");

export const scope = (workspace: string, kind: string) => and(eq(entries.workspaceId, workspace), eq(entries.kind, kind));

// Within a transaction. Serialize number allocation per workspace and edits per entry.
export const lockEntry = (workspaceId: string, kind: string, slug: string, expected: number, create = false) =>
  Effect.gen(function* () {
    const where = scope(workspaceId, kind);
    if (create)
      yield* query((db) => db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, workspaceId)).for("update"));
    const [entry] = yield* query((db) =>
      db
        .select()
        .from(entries)
        .where(and(where, eq(entries.slug, slug)))
        .for("update"),
    );
    if (entry) {
      if (entry.latest !== expected)
        return yield* new Conflict({ reason: "Revision changed. Reload the entry before continuing." });
      return entry;
    }
    if (!create) return yield* new NotFound({ what: kind, id: slug });
    const [last] = yield* query((db) =>
      db
        .select({ n: max(entries.number) })
        .from(entries)
        .where(where),
    );
    const [added] = yield* query((db) =>
      db
        .insert(entries)
        .values({ workspaceId, kind, slug, latest: 0, number: (last?.n ?? 0) + 1 })
        .returning(),
    );
    return added!;
  });
