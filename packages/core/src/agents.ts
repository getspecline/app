import { NotFound } from "@specline/contract";
import { and, desc, eq, isNull } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken } from "./db/auth-schema.ts";
import { query, schema, transaction } from "./db/index.ts";

const userIdOf = (memberId: string) =>
  query((db) => db.select({ userId: schema.members.userId }).from(schema.members).where(eq(schema.members.id, memberId))).pipe(
    Effect.map((rows) => rows[0]?.userId ?? null),
  );

/** The MCP clients a member has allowed to act for them, newest first. */
export const connectedAgents = (memberId: string) =>
  Effect.gen(function* () {
    const userId = yield* userIdOf(memberId);
    if (!userId) return [];
    const rows = yield* query((db) =>
      db
        .select({ name: oauthClient.name, clientId: oauthClient.clientId, connectedAt: oauthConsent.createdAt })
        .from(oauthConsent)
        .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
        .where(eq(oauthConsent.userId, userId))
        .orderBy(desc(oauthConsent.createdAt)),
    );
    return rows.map((r) => ({ name: r.name ?? r.clientId, clientId: r.clientId, connectedAt: r.connectedAt.toISOString() }));
  });

/**
 * Whether the user still allows this client to act for them. Access tokens are JWTs checked without
 * the database, so the MCP endpoint asks this on every call to make disconnecting take effect at once.
 */
export const agentConnected = (userId: string, clientId: string) =>
  query((db) =>
    db.select({ id: oauthConsent.id }).from(oauthConsent).where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId))).limit(1),
  ).pipe(Effect.map((rows) => rows.length > 0));

/** Disconnects an agent: removes the member's consent and revokes the tokens issued to it for them. */
export const disconnectAgent = (memberId: string, clientId: string) =>
  transaction(
    Effect.gen(function* () {
      const userId = yield* userIdOf(memberId);
      const removed = userId
        ? yield* query((db) =>
            db.delete(oauthConsent).where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId))).returning({ id: oauthConsent.id }),
          )
        : [];
      if (removed.length === 0) return yield* new NotFound({ what: "connected agent", id: clientId });
      const revoked = new Date();
      for (const table of [oauthRefreshToken, oauthAccessToken]) {
        yield* query((db) =>
          db.update(table).set({ revoked }).where(and(eq(table.userId, userId!), eq(table.clientId, clientId), isNull(table.revoked))),
        );
      }
      return { clientId };
    }),
  );
