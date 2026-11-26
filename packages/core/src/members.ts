import { type Role, NotFound } from "@specline/contract";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { query, schema } from "./db/index.ts";

export type Member = typeof schema.members.$inferSelect;

export const addMember = (input: { email: string; name: string; role: Role }) =>
  query((db) => db.insert(schema.members).values({ ...input, email: input.email.toLowerCase() }).returning()).pipe(
    Effect.map((rows) => rows[0]!),
  );

export const memberByEmail = (email: string) =>
  query((db) => db.select().from(schema.members).where(eq(schema.members.email, email.toLowerCase()))).pipe(
    Effect.flatMap((rows) => (rows[0] ? Effect.succeed(rows[0]) : Effect.fail(new NotFound({ what: "member", id: email })))),
  );

export const memberByUserId = (userId: string) =>
  query((db) => db.select().from(schema.members).where(eq(schema.members.userId, userId))).pipe(
    Effect.map((rows) => rows[0] ?? null),
  );

/** Links a member to the auth user they signed in as. Only ever set once. */
export const linkUser = (memberId: string, userId: string) =>
  query((db) => db.update(schema.members).set({ userId }).where(eq(schema.members.id, memberId)));

export const listMembers = query((db) => db.select().from(schema.members).orderBy(schema.members.name));
