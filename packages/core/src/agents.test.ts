import { eq } from "drizzle-orm";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import { agentConnected, connectedAgents, disconnectAgent } from "./agents.ts";
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken, user } from "./db/auth-schema.ts";
import { query } from "./db/index.ts";
import { addMember, linkUser } from "./members.ts";
import { testDatabase } from "./test/db.ts";

const db = await testDatabase();
let memberId: string;
const now = new Date();
const later = new Date(Date.now() + 3600_000);

beforeAll(async () => {
  const member = await db.run(addMember({ email: "ilse@frontyr.example", name: "Ilse", role: "admin" }));
  memberId = member.id;
  await db.run(
    query(async (d) => {
      await d.insert(user).values({ id: "u1", name: "Ilse", email: "ilse@frontyr.example" });
      for (const { id, name } of [{ id: "c1", name: "Claude Code" }, { id: "c2", name: "Cursor" }]) {
        await d.insert(oauthClient).values({ id, clientId: id, name, redirectUris: ["http://127.0.0.1/cb"] });
        await d.insert(oauthConsent).values({ id: `consent-${id}`, clientId: id, userId: "u1", scopes: ["openid"], createdAt: now, updatedAt: now });
        await d.insert(oauthRefreshToken).values({ id: `r-${id}`, token: `r-${id}`, clientId: id, userId: "u1", expiresAt: later, createdAt: now, scopes: ["openid"] });
        await d.insert(oauthAccessToken).values({ id: `a-${id}`, token: `a-${id}`, clientId: id, userId: "u1", expiresAt: later, createdAt: now, scopes: ["openid"] });
      }
    }),
  );
  await db.run(linkUser(member.id, "u1"));
});

describe("disconnectAgent", () => {
  it("lists connected agents with their client id", async () => {
    const agents = await db.run(connectedAgents(memberId));
    expect(agents.map((a) => [a.name, a.clientId]).sort()).toEqual([["Claude Code", "c1"], ["Cursor", "c2"]]);
    expect(await db.run(agentConnected("u1", "c1"))).toBe(true);
  });

  it("revokes one agent: its consent goes, its tokens are revoked, the other agent stays", async () => {
    expect(await db.run(disconnectAgent(memberId, "c1"))).toEqual({ clientId: "c1" });
    expect((await db.run(connectedAgents(memberId))).map((a) => a.clientId)).toEqual(["c2"]);
    expect(await db.run(agentConnected("u1", "c1"))).toBe(false);
    expect(await db.run(agentConnected("u1", "c2"))).toBe(true);
    const [refresh] = await db.run(query((d) => d.select().from(oauthRefreshToken).where(eq(oauthRefreshToken.id, "r-c1"))));
    expect(refresh!.revoked).not.toBeNull();
  });

  it("refuses an agent the member has not connected", async () => {
    const exit = await db.exit(disconnectAgent(memberId, "c1"));
    const failure = Exit.isFailure(exit) ? exit.cause.reasons.find((r) => r._tag === "Fail") : undefined;
    expect(failure && "error" in failure ? (failure.error as { _tag: string })._tag : undefined).toBe("NotFound");
  });
});
