import { and, eq } from "drizzle-orm";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@specline/contract";
import {
  agentMember,
  bindAgent,
  connectedAgents,
  disconnectAgent,
  disconnectMemberAgent,
  everConnectedAgent,
  recordAgentUse,
  renameAgent,
} from "./agents.ts";
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken, user } from "./db/auth-schema.ts";
import { query, schema } from "./db/index.ts";
import { createDocument } from "./documents.ts";
import { listTeam } from "./members.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();
let ws: { id: string; slug: string };
let memberId: string;
let ottoId: string;
let ilse: Actor;
let otto: Actor;
const now = new Date();
const later = new Date(Date.now() + 3600_000);

beforeAll(async () => {
  ws = await db.run(testWorkspace("agents"));
  ilse = await db.run(testMember(ws.id, { email: "ilse@frontyr.example", name: "Ilse", role: "admin", userId: "u1" }));
  memberId = ilse.memberId;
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
  for (const id of ["c1", "c2"]) await db.run(bindAgent(ilse, "u1", id));

  otto = await db.run(testMember(ws.id, { email: "otto@frontyr.example", name: "Otto", role: "member", userId: "u2" }));
  ottoId = otto.memberId;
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
  for (const id of ["c3", "c4"]) await db.run(bindAgent(otto, "u2", id));
});

/** Whether the account still allows the client, as the MCP endpoint asks it. */
const connected = async (userId: string, clientId: string) => (await db.run(agentMember(userId, clientId))) !== null;

const errorTag = (exit: Exit.Exit<unknown, unknown>) => {
  const failure = Exit.isFailure(exit) ? exit.cause.reasons.find((r) => r._tag === "Fail") : undefined;
  return failure && "error" in failure ? (failure.error as { _tag: string })._tag : undefined;
};

describe("disconnectAgent", () => {
  it("lists connected agents with their client id", async () => {
    const agents = await db.run(connectedAgents(ilse));
    expect(agents.map((a) => [a.name, a.clientId]).sort()).toEqual([["Claude Code", "c1"], ["Cursor", "c2"]]);
    expect(await connected("u1", "c1")).toBe(true);
  });

  it("revokes one agent: its consent goes, its tokens are revoked, the other agent stays", async () => {
    expect(await db.run(disconnectAgent(ilse, "c1"))).toEqual({ clientId: "c1" });
    expect((await db.run(connectedAgents(ilse))).map((a) => a.clientId)).toEqual(["c2"]);
    expect(await connected("u1", "c1")).toBe(false);
    expect(await connected("u1", "c2")).toBe(true);
    const [refresh] = await db.run(query((d) => d.select().from(oauthRefreshToken).where(eq(oauthRefreshToken.id, "r-c1"))));
    expect(refresh!.revoked).not.toBeNull();
    const [access] = await db.run(query((d) => d.select().from(oauthAccessToken).where(eq(oauthAccessToken.id, "a-c1"))));
    expect(access!.revoked).not.toBeNull();
    expect(await db.run(query((d) => d.select().from(schema.agentWorkspaces).where(eq(schema.agentWorkspaces.clientId, "c1"))))).toEqual([]);
  });

  it("refuses an agent the member has not connected", async () => {
    expect(errorTag(await db.exit(disconnectAgent(ilse, "c1")))).toBe("NotFound");
  });
});

describe("renameAgent", () => {
  it("names an agent; the client name stays alongside", async () => {
    const renamed = await db.run(renameAgent(otto, "c3", "  Claude Code on my laptop "));
    expect(renamed).toMatchObject({ clientId: "c3", name: "Claude Code on my laptop", clientName: "Claude Code" });
    const agents = await db.run(connectedAgents(otto));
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
    const team = await db.run(listTeam(ilse));
    const byName = Object.fromEntries(team.map((m) => [m.name, m.agents.map((a) => [a.clientId, a.name, a.clientName])]));
    expect(byName.Ilse).toEqual([["c2", "Cursor", "Cursor"]]);
    expect(byName.Otto!.sort()).toEqual([["c3", "Laptop", "Claude Code"], ["c4", "Claude Code", "Claude Code"]]);
  });

  it("a member cannot disconnect someone else's agent", async () => {
    expect(errorTag(await db.exit(disconnectMemberAgent(otto, memberId, "c2")))).toBe("NotAllowed");
    expect(await connected("u1", "c2")).toBe(true);
  });

  it("a member can disconnect their own through the team page", async () => {
    expect(await db.run(disconnectMemberAgent(otto, ottoId, "c4"))).toEqual({ clientId: "c4" });
    expect(await connected("u2", "c4")).toBe(false);
  });

  it("an admin can disconnect anyone's; the agent's name goes with it", async () => {
    expect(await db.run(disconnectMemberAgent(ilse, ottoId, "c3"))).toEqual({ clientId: "c3" });
    expect(await connected("u2", "c3")).toBe(false);
    expect(await db.run(connectedAgents(otto))).toEqual([]);
    expect(errorTag(await db.exit(disconnectMemberAgent(ilse, ottoId, "c3")))).toBe("NotFound");
  });

  it("an admin acting through an agent cannot disconnect someone else's", async () => {
    expect(errorTag(await db.exit(disconnectMemberAgent({ ...ilse, viaAgent: true, clientName: "Cursor" }, ottoId, "c3")))).toBe("NotAllowed");
  });
});

describe("recordAgentUse", () => {
  const usedAt = async () => (await db.run(connectedAgents(ilse))).find((a) => a.clientId === "c2")!.lastUsedAt;

  it("is null until the agent makes a call, then records when", async () => {
    expect(await usedAt()).toBeNull();
    const first = new Date("2026-03-01T10:00:00Z");
    await db.run(recordAgentUse(ilse, "c2", first));
    expect(await usedAt()).toBe(first.toISOString());
  });

  it("writes at most once a minute", async () => {
    await db.run(recordAgentUse(ilse, "c2", new Date("2026-03-01T10:00:40Z")));
    expect(await usedAt()).toBe("2026-03-01T10:00:00.000Z");
    await db.run(recordAgentUse(ilse, "c2", new Date("2026-03-01T10:01:01Z")));
    expect(await usedAt()).toBe("2026-03-01T10:01:01.000Z");
  });

  it("keeps the agent's custom name, and shows on the team page", async () => {
    await db.run(renameAgent(ilse, "c2", "Cursor at work"));
    await db.run(recordAgentUse(ilse, "c2", new Date("2026-03-01T11:00:00Z")));
    const [agent] = (await db.run(listTeam(ilse))).find((m) => m.id === memberId)!.agents;
    expect(agent).toMatchObject({ name: "Cursor at work", lastUsedAt: "2026-03-01T11:00:00.000Z" });
    await db.run(renameAgent(ilse, "c2", null));
  });
});

describe("everConnectedAgent", () => {
  it("is true while an agent is connected, false once none is and none ever did anything, true after an agent did something", async () => {
    expect(await db.run(everConnectedAgent(ilse))).toBe(true);
    expect(await db.run(connectedAgents(otto))).toEqual([]);
    // Otto's agents were disconnected without ever doing anything; revoked tokens belong to the account, not the workspace.
    expect(await db.run(everConnectedAgent(otto))).toBe(false);
    await db.run(createDocument({ ...otto, viaAgent: true, clientName: "Claude Code" }, "---\ntitle: Done by an agent\n---\n\n# Overview\nHello.\n"));
    expect(await db.run(everConnectedAgent(otto))).toBe(true);
    const newcomer = await db.run(testMember(ws.id, { email: "nell@frontyr.example", name: "Nell", role: "member" }));
    expect(await db.run(everConnectedAgent(newcomer))).toBe(false);
  });
});

describe("binding a connection to a workspace", () => {
  /** Ilse's account in a second workspace. */
  let ilseThere: Actor;
  let ws2: { id: string; slug: string };
  const binding = (clientId: string) =>
    query((d) => d.select().from(schema.agentWorkspaces).where(and(eq(schema.agentWorkspaces.userId, "u1"), eq(schema.agentWorkspaces.clientId, clientId))));

  beforeAll(async () => {
    ws2 = await db.run(testWorkspace("agents-two"));
    ilseThere = await db.run(testMember(ws2.id, { email: "ilse@frontyr.example", name: "Ilse elsewhere", role: "member", userId: "u1" }));
    await db.run(
      query(async (d) => {
        for (const id of ["c5", "c6", "c7", "c8"]) {
          await d.insert(oauthClient).values({ id, clientId: id, name: `Agent ${id}`, redirectUris: ["http://127.0.0.1/cb"] });
        }
        // c6 has no consent: the person never allowed it.
        for (const id of ["c5", "c7", "c8"]) {
          await d.insert(oauthConsent).values({ id: `consent-${id}`, clientId: id, userId: "u1", scopes: ["openid"], createdAt: now, updatedAt: now });
        }
        await d.insert(oauthRefreshToken).values({ id: "r-c5", token: "r-c5", clientId: "c5", userId: "u1", expiresAt: later, createdAt: now, scopes: ["openid"] });
      }),
    );
  });

  it("an allowed but unbound connection has no member", async () => {
    expect(await db.run(agentMember("u1", "c5"))).toBeNull();
    expect((await db.run(connectedAgents(ilse))).map((a) => a.clientId)).not.toContain("c5");
  });

  it("binds a connection to the actor's member, and only for the actor's own account", async () => {
    expect(errorTag(await db.exit(bindAgent(otto, "u1", "c5")))).toBe("NotFound");
    expect(await db.run(agentMember("u1", "c5"))).toBeNull();
    await db.run(bindAgent(ilse, "u1", "c5"));
    expect(await db.run(agentMember("u1", "c5"))).toEqual({ workspaceId: ws.id, memberId: ilse.memberId, name: "Ilse", role: "admin" });
    expect((await db.run(connectedAgents(ilse))).map((a) => a.clientId)).toContain("c5");
    expect(await db.run(connectedAgents(ilseThere))).toEqual([]);
  });

  it("binding again to the same member changes nothing", async () => {
    expect(await db.run(bindAgent(ilse, "u1", "c5"))).toEqual({ clientId: "c5" });
    expect((await db.run(agentMember("u1", "c5")))?.memberId).toBe(ilse.memberId);
    expect(await db.run(binding("c5"))).toHaveLength(1);
  });

  it("refuses to move a connected agent to another workspace", async () => {
    await db.run(renameAgent(ilse, "c5", "Old name"));
    const exit = await db.exit(bindAgent(ilseThere, "u1", "c5"));
    expect(errorTag(exit)).toBe("InvalidInput");
    expect(JSON.stringify(exit)).toContain("already connected in agents");
    // Its tokens keep working where they were allowed, under the name given there.
    expect(await db.run(agentMember("u1", "c5"))).toEqual({ workspaceId: ws.id, memberId: ilse.memberId, name: "Ilse", role: "admin" });
    expect((await db.run(connectedAgents(ilse))).map((a) => [a.clientId, a.name])).toContainEqual(["c5", "Old name"]);
    expect(await db.run(connectedAgents(ilseThere))).toEqual([]);
  });

  it("moves a connection whose member was removed", async () => {
    await db.run(query((d) => d.update(schema.members).set({ removedAt: new Date() }).where(eq(schema.members.id, ilse.memberId))));
    await db.run(bindAgent(ilseThere, "u1", "c5"));
    await db.run(query((d) => d.update(schema.members).set({ removedAt: null }).where(eq(schema.members.id, ilse.memberId))));
    expect(await db.run(agentMember("u1", "c5"))).toEqual({ workspaceId: ws2.id, memberId: ilseThere.memberId, name: "Ilse elsewhere", role: "member" });
    expect((await db.run(connectedAgents(ilse))).map((a) => a.clientId)).not.toContain("c5");
    expect((await db.run(connectedAgents(ilseThere))).map((a) => [a.clientId, a.name])).toEqual([["c5", "Agent c5"]]);
    expect(await db.run(binding("c5"))).toHaveLength(1);
  });

  it("disconnects only from the member it is bound to", async () => {
    expect(errorTag(await db.exit(disconnectAgent(ilse, "c5")))).toBe("NotFound");
    expect(errorTag(await db.exit(disconnectMemberAgent(ilse, ilseThere.memberId, "c5")))).toBe("NotFound");
    expect(await connected("u1", "c5")).toBe(true);
    expect(await db.run(disconnectAgent(ilseThere, "c5"))).toEqual({ clientId: "c5" });
    expect(await connected("u1", "c5")).toBe(false);
    expect(await db.run(binding("c5"))).toEqual([]);
    const [refresh] = await db.run(query((d) => d.select().from(oauthRefreshToken).where(eq(oauthRefreshToken.id, "r-c5"))));
    expect(refresh!.revoked).not.toBeNull();
  });

  it("a bound connection without the person's consent has no member", async () => {
    await db.run(bindAgent(ilse, "u1", "c6"));
    expect(await db.run(agentMember("u1", "c6"))).toBeNull();
    expect((await db.run(connectedAgents(ilse))).map((a) => a.clientId)).not.toContain("c6");
  });

  it("a connection bound to someone else's member has no member", async () => {
    await db.run(query((d) => d.insert(schema.agentWorkspaces).values({ userId: "u1", clientId: "c7", memberId: otto.memberId })));
    expect(await db.run(agentMember("u1", "c7"))).toBeNull();
    expect((await db.run(connectedAgents(otto))).map((a) => a.clientId)).not.toContain("c7");
  });

  it("a connection bound to a removed member has no member, and cannot be bound there again", async () => {
    await db.run(bindAgent(ilseThere, "u1", "c8"));
    expect((await db.run(agentMember("u1", "c8")))?.memberId).toBe(ilseThere.memberId);
    await db.run(query((d) => d.update(schema.members).set({ removedAt: new Date() }).where(eq(schema.members.id, ilseThere.memberId))));
    expect(await db.run(agentMember("u1", "c8"))).toBeNull();
    expect(errorTag(await db.exit(bindAgent(ilseThere, "u1", "c8")))).toBe("NotFound");
    await db.run(query((d) => d.update(schema.members).set({ removedAt: null }).where(eq(schema.members.id, ilseThere.memberId))));
  });

  it("refuses a client nobody registered", async () => {
    expect(errorTag(await db.exit(bindAgent(ilse, "u1", "no-such-client")))).toBe("NotFound");
  });

  describe("the consent page binds before the person allows", () => {
    const consent = (clientId: string) =>
      query((d) => d.insert(oauthConsent).values({ id: `consent-${clientId}`, clientId, userId: "u1", scopes: ["openid"], createdAt: now, updatedAt: now }));
    const allowedAgent = async (clientId: string) => {
      await db.run(query((d) => d.insert(oauthClient).values({ id: clientId, clientId, name: `Agent ${clientId}`, redirectUris: ["http://127.0.0.1/cb"] })));
      return clientId;
    };

    it("binding needs no consent, and grants nothing until the person allows", async () => {
      const clientId = await allowedAgent("c10");
      // Pressing Allow binds first: the consent row does not exist yet.
      expect(await db.run(bindAgent(ilseThere, "u1", clientId))).toEqual({ clientId });
      expect(await db.run(binding(clientId))).toHaveLength(1);
      expect(await db.run(agentMember("u1", clientId))).toBeNull();
      expect((await db.run(connectedAgents(ilseThere))).map((a) => a.clientId)).not.toContain(clientId);
      // Then the consent is posted: now the agent works, in the workspace that was chosen.
      await db.run(consent(clientId));
      expect((await db.run(agentMember("u1", clientId)))?.workspaceId).toBe(ws2.id);
      expect((await db.run(connectedAgents(ilseThere))).map((a) => a.clientId)).toContain(clientId);
    });

    it("a binding whose person then denies leaves the agent unable to work, and is not counted as connecting one", async () => {
      const clientId = await allowedAgent("c11");
      await db.run(query((d) => d.insert(user).values({ id: "u3", name: "Nora", email: "nora@frontyr.example" })));
      const newcomer = await db.run(testMember(ws2.id, { email: "nora@frontyr.example", name: "Nora", role: "member", userId: "u3" }));
      await db.run(bindAgent(newcomer, "u3", clientId));
      // Deny writes no consent.
      expect(await db.run(agentMember("u3", clientId))).toBeNull();
      expect(await db.run(connectedAgents(newcomer))).toEqual([]);
      expect(await db.run(everConnectedAgent(newcomer))).toBe(false);
    });

    it("picking another workspace for an agent already allowed fails, and its tokens stay where they were", async () => {
      const clientId = await allowedAgent("c12");
      await db.run(bindAgent(ilse, "u1", clientId));
      await db.run(consent(clientId));
      expect((await db.run(agentMember("u1", clientId)))?.workspaceId).toBe(ws.id);
      // A later consent page for the same client binds in the other workspace first: refused, so the page posts no consent.
      expect(errorTag(await db.exit(bindAgent(ilseThere, "u1", clientId)))).toBe("InvalidInput");
      expect((await db.run(agentMember("u1", clientId)))?.workspaceId).toBe(ws.id);
      expect((await db.run(connectedAgents(ilse))).map((a) => a.clientId)).toContain(clientId);
      expect((await db.run(connectedAgents(ilseThere))).map((a) => a.clientId)).not.toContain(clientId);
      expect(await db.run(binding(clientId))).toHaveLength(1);
    });

    it("an attempt that was denied or abandoned can be bound elsewhere", async () => {
      const clientId = await allowedAgent("c13");
      await db.run(bindAgent(ilse, "u1", clientId));
      // No consent was posted. Trying again in the other workspace moves the binding.
      await db.run(bindAgent(ilseThere, "u1", clientId));
      await db.run(consent(clientId));
      expect((await db.run(agentMember("u1", clientId)))?.workspaceId).toBe(ws2.id);
      expect(await db.run(binding(clientId))).toHaveLength(1);
    });
  });
});
