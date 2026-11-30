import type { Actor, Role } from "@specline/contract";
import * as Effect from "effect/Effect";
import { query, schema } from "../db/index.ts";

/** A workspace made directly, for tests. */
export const testWorkspace = (slug: string) =>
  query((db) => db.insert(schema.workspaces).values({ slug, name: slug }).returning()).pipe(Effect.map((rows) => rows[0]!));

/** A member made directly in a workspace, and the actor they are. */
export const testMember = (workspaceId: string, input: { email: string; name: string; role?: Role; userId?: string }) =>
  query((db) =>
    db
      .insert(schema.members)
      .values({ workspaceId, email: input.email, name: input.name, role: input.role ?? "member", userId: input.userId ?? null })
      .returning(),
  ).pipe(
    Effect.map(([row]): Actor => ({ workspaceId, memberId: row!.id, name: row!.name, role: row!.role, viaAgent: false, clientName: null })),
  );
