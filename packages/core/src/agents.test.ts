import { eq } from "drizzle-orm";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@specline/contract";
import { agentConnected, connectedAgents, disconnectAgent, disconnectMemberAgent, everConnectedAgent, recordAgentUse, renameAgent } from "./agents.ts";
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken, user } from "./db/auth-schema.ts";
import { query } from "./db/index.ts";
import { addMember, linkUser, listTeam } from "./members.ts";
import { testDatabase } from "./test/db.ts";

const db = await testDatabase();
let memberId: string;
let ottoId: string;
let ilse: Actor;
let otto: Actor;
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
  ilse = { memberId, name: "Ilse", role: "admin", viaAgent: false, clientName: null };

  const other = await db.run(addMember({ email: "otto@frontyr.example", name: "Otto", role: "member" }));
  ottoId = other.id;
  otto = { memberId: ottoId, name: "Otto", role: "member", viaAgent: false, clientName: null };
  await db.run(
    query(async (d) => {
      await d.insert(user).values({ id: "u2", name: "Otto", email: "otto@frontyr.example" });
      for (const id of ["c3", "c4"]) {
        await d.insert(oauthClient).values({ id, clientId: id, name: "Claude Code", redirectUris: ["http://127.0.0.1/cb"] });
        await d.insert(oauthConsent).values({ id: `consent-${id}`, clientId: id, userId: "u2", scopes: ["openid"], createdAt: now, updatedAt: now });
        await d.insert(oauthRefreshToken).values({ id: `r-${id}`, token: `r-${id}`, clientId: id, userId: "u2", expiresAt: later, createdAt: now, scopes: ["openid"] });
      }
    }),
  );
  await db.run(linkUser(ottoId, "u2"));
});

const errorTag = (exit: Exit.Exit<unknown, unknown>) => {
  const failure = Exit.isFailure(exit) ? exit.cause.reasons.find((r) => r._tag === "Fail") : undefined;
  return failure && "error" in failure ? (failure.error as { _tag: string })._tag : undefined;
};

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
    expect(errorTag(await db.exit(disconnectAgent(memberId, "c1")))).toBe("NotFound");
  });
});

describe("renameAgent", () => {
  it("names an agent; the client name stays alongside", async () => {
    const renamed = await db.run(renameAgent(otto, "c3", "  Claude Code on my laptop "));
    expect(renamed).toMatchObject({ clientId: "c3", name: "Claude Code on my laptop", clientName: "Claude Code" });
    const agents = await db.run(connectedAgents(ottoId));
    expect(agents.find((a) => a.clientId === "c3")).toMatchObject({ name: "Claude Code on my laptop", clientName: "Claude Code" });
    expect(agents.find((a) => a.clientId === "c4")).toMatchObject({ name: "Claude Code", clientName: "Claude Code" });
  });

  it("renames again, and null goes back to the client name", async () => {
    expect((await db.run(renameAgent(otto, "c3", "Desktop"))).name).toBe("Desktop");
    expect((await db.run(renameAgent(otto, "c3", null))).name).toBe("Claude Code");
    expect((await db.run(renameAgent(otto, "c3", "Laptop"))).name).toBe("Laptop");
  });

  it("refuses blank and over-long names", async () => {
    expect(errorTag(await db.exit(renameAgent(otto, "c3", "   ")))).toBe("InvalidInput");
    expect(errorTag(await db.exit(renameAgent(otto, "c3", "x".repeat(61))))).toBe("InvalidInput");
    expect((await db.run(renameAgent(otto, "c3", "x".repeat(60)))).name).toHaveLength(60);
    await db.run(renameAgent(otto, "c3", "Laptop"));
  });

  it("only renames one's own agents", async () => {
    expect(errorTag(await db.exit(renameAgent(ilse, "c3", "Mine now")))).toBe("NotFound");
    expect(errorTag(await db.exit(renameAgent(otto, "c2", "Mine now")))).toBe("NotFound");
  });
});

describe("agents across the team", () => {
  it("lists every member with their agents", async () => {
    const team = await db.run(listTeam);
    const byName = Object.fromEntries(team.map((m) => [m.name, m.agents.map((a) => [a.clientId, a.name, a.clientName])]));
    expect(byName.Ilse).toEqual([["c2", "Cursor", "Cursor"]]);
    expect(byName.Otto!.sort()).toEqual([["c3", "Laptop", "Claude Code"], ["c4", "Claude Code", "Claude Code"]]);
  });

  it("a member cannot disconnect someone else's agent", async () => {
    expect(errorTag(await db.exit(disconnectMemberAgent(otto, memberId, "c2")))).toBe("NotAllowed");
    expect(await db.run(agentConnected("u1", "c2"))).toBe(true);
  });

  it("a member can disconnect their own through the team page", async () => {
    expect(await db.run(disconnectMemberAgent(otto, ottoId, "c4"))).toEqual({ clientId: "c4" });
    expect(await db.run(agentConnected("u2", "c4"))).toBe(false);
  });

  it("an admin can disconnect anyone's; the agent's name goes with it", async () => {
    expect(await db.run(disconnectMemberAgent(ilse, ottoId, "c3"))).toEqual({ clientId: "c3" });
    expect(await db.run(agentConnected("u2", "c3"))).toBe(false);
    expect(await db.run(connectedAgents(ottoId))).toEqual([]);
    expect(errorTag(await db.exit(disconnectMemberAgent(ilse, ottoId, "c3")))).toBe("NotFound");
  });

  it("an admin acting through an agent cannot disconnect someone else's", async () => {
    expect(errorTag(await db.exit(disconnectMemberAgent({ ...ilse, viaAgent: true, clientName: "Cursor" }, ottoId, "c3")))).toBe("NotAllowed");
  });
});

describe("recordAgentUse", () => {
  const usedAt = async () => (await db.run(connectedAgents(memberId))).find((a) => a.clientId === "c2")!.lastUsedAt;

  it("is null until the agent makes a call, then records when", async () => {
    expect(await usedAt()).toBeNull();
    const first = new Date("2026-03-01T10:00:00Z");
    await db.run(recordAgentUse(memberId, "c2", first));
    expect(await usedAt()).toBe(first.toISOString());
  });

  it("writes at most once a minute", async () => {
    await db.run(recordAgentUse(memberId, "c2", new Date("2026-03-01T10:00:40Z")));
    expect(await usedAt()).toBe("2026-03-01T10:00:00.000Z");
    await db.run(recordAgentUse(memberId, "c2", new Date("2026-03-01T10:01:01Z")));
    expect(await usedAt()).toBe("2026-03-01T10:01:01.000Z");
  });

  it("keeps the agent's custom name, and shows on the team page", async () => {
    await db.run(renameAgent(ilse, "c2", "Cursor at work"));
    await db.run(recordAgentUse(memberId, "c2", new Date("2026-03-01T11:00:00Z")));
    const [agent] = (await db.run(listTeam)).find((m) => m.id === memberId)!.agents;
    expect(agent).toMatchObject({ name: "Cursor at work", lastUsedAt: "2026-03-01T11:00:00.000Z" });
    await db.run(renameAgent(ilse, "c2", null));
  });
});

describe("everConnectedAgent", () => {
  it("stays true after every agent is disconnected, and is false for someone who never connected one", async () => {
    expect(await db.run(connectedAgents(ottoId))).toEqual([]);
    expect(await db.run(everConnectedAgent(ottoId))).toBe(true);
    const newcomer = await db.run(addMember({ email: "nell@frontyr.example", name: "Nell", role: "member" }));
    expect(await db.run(everConnectedAgent(newcomer.id))).toBe(false);
  });
});
