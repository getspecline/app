import { desc, eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { oauthClient, oauthConsent } from "./db/auth-schema.ts";
import { query, schema } from "./db/index.ts";

/** The MCP clients a member has allowed to act for them, newest first. */
export const connectedAgents = (memberId: string) =>
  Effect.gen(function* () {
    const [member] = yield* query((db) => db.select({ userId: schema.members.userId }).from(schema.members).where(eq(schema.members.id, memberId)));
    if (!member?.userId) return [];
    const userId = member.userId;
    const rows = yield* query((db) =>
      db
        .select({ name: oauthClient.name, clientId: oauthClient.clientId, connectedAt: oauthConsent.createdAt })
        .from(oauthConsent)
        .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
        .where(eq(oauthConsent.userId, userId))
        .orderBy(desc(oauthConsent.createdAt)),
    );
    return rows.map((r) => ({ name: r.name ?? r.clientId, connectedAt: r.connectedAt.toISOString() }));
  });
