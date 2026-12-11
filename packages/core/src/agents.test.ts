import { eq } from "drizzle-orm";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@specline/contract";
import {
  agentMembers,
  connectedAgents,
  disconnectAgent,
  disconnectMemberAgent,
  everConnectedAgent,
  grantAgent,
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
  for (const id of ["c1", "c2"]) await db.run(grantAgent("u1", id, { all: false, workspaces: [ws.slug] }));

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
  for (const id of ["c3", "c4"]) await db.run(grantAgent("u2", id, { all: false, workspaces: [ws.slug] }));
});

/** Whether the account still allows the client, as the MCP endpoint asks it. */
const connected = async (userId: string, clientId: string) => (await db.run(agentMembers(userId, clientId))).length > 0;
/** The workspaces a connection works in, by id. */
const workspacesOf = async (userId: string, clientId: string) => (await db.run(agentMembers(userId, clientId))).map((m) => m.workspaceId).sort();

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

describe("choosing the workspaces a connection works in", () => {
  /** Ilse's account in two more workspaces. */
  let ilseThere: Actor;
  let ilseThird: Actor;
  let ws2: { id: string; slug: string };
  let ws3: { id: string; slug: string };
  const consent = (clientId: string) =>
    query((d) => d.insert(oauthConsent).values({ id: `consent-${clientId}`, clientId, userId: "u1", scopes: ["openid"], createdAt: now, updatedAt: now }));
  const client = async (clientId: string, { allowed = true } = {}) => {
    await db.run(query((d) => d.insert(oauthClient).values({ id: clientId, clientId, name: `Agent ${clientId}`, redirectUris: ["http://127.0.0.1/cb"] })));
    if (allowed) await db.run(consent(clientId));
    await db.run(
      query((d) => d.insert(oauthRefreshToken).values({ id: `r-${clientId}`, token: `r-${clientId}`, clientId, userId: "u1", expiresAt: later, createdAt: now, scopes: ["openid"] })),
    );
    return clientId;
  };
  const only = (...slugs: string[]) => ({ all: false as const, workspaces: slugs });
  const refreshRevoked = async (clientId: string) =>
    (await db.run(query((d) => d.select().from(oauthRefreshToken).where(eq(oauthRefreshToken.id, `r-${clientId}`)))))[0]!.revoked !== null;

  beforeAll(async () => {
    ws2 = await db.run(testWorkspace("agents-two"));
    ws3 = await db.run(testWorkspace("agents-three"));
    ilseThere = await db.run(testMember(ws2.id, { email: "ilse@frontyr.example", name: "Ilse elsewhere", role: "member", userId: "u1" }));
    ilseThird = await db.run(testMember(ws3.id, { email: "ilse@frontyr.example", name: "Ilse third", role: "member", userId: "u1" }));
  });

  it("an allowed connection without access has no member", async () => {
    const clientId = await client("c5");
    expect(await db.run(agentMembers("u1", clientId))).toEqual([]);
    expect((await db.run(connectedAgents(ilse))).map((a) => a.clientId)).not.toContain(clientId);
  });

  it("works in each chosen workspace as the account's member there, and nowhere else", async () => {
    await db.run(grantAgent("u1", "c5", only(ws.slug, ws2.slug)));
    expect(await db.run(agentMembers("u1", "c5"))).toEqual(
      expect.arrayContaining([
        { workspaceId: ws.id, workspaceSlug: ws.slug, workspaceName: expect.any(String), memberId: ilse.memberId, name: "Ilse", role: "admin" },
        { workspaceId: ws2.id, workspaceSlug: ws2.slug, workspaceName: expect.any(String), memberId: ilseThere.memberId, name: "Ilse elsewhere", role: "member" },
      ]),
    );
    expect(await workspacesOf("u1", "c5")).toEqual([ws.id, ws2.id].sort());
    expect((await db.run(connectedAgents(ilse))).map((a) => a.clientId)).toContain("c5");
    expect((await db.run(connectedAgents(ilseThere))).map((a) => a.clientId)).toContain("c5");
    expect(await db.run(connectedAgents(ilseThird))).toEqual([]);
  });

  it("all workspaces covers every one the account is in, including those it joins later", async () => {
    const clientId = await client("c6");
    await db.run(grantAgent("u1", clientId, { all: true }));
    expect(await workspacesOf("u1", clientId)).toEqual([ws.id, ws2.id, ws3.id].sort());
    const ws4 = await db.run(testWorkspace("agents-four"));
    const ilseFourth = await db.run(testMember(ws4.id, { email: "ilse@frontyr.example", name: "Ilse fourth", userId: "u1" }));
    expect(await workspacesOf("u1", clientId)).toContain(ws4.id);
    expect((await db.run(connectedAgents(ilseFourth))).map((a) => a.clientId)).toEqual([clientId]);
    // Not where the account is no longer a member.
    await db.run(query((d) => d.update(schema.members).set({ removedAt: new Date() }).where(eq(schema.members.id, ilseFourth.memberId))));
    expect(await workspacesOf("u1", clientId)).not.toContain(ws4.id);
  });

  it("refuses workspaces the account is not in, and an empty choice", async () => {
    const other = await db.run(testWorkspace("agents-stranger"));
    expect(errorTag(await db.exit(grantAgent("u1", "c5", only(ws.slug, other.slug))))).toBe("NotFound");
    expect(errorTag(await db.exit(grantAgent("u2", "c5", only(ws2.slug))))).toBe("NotFound");
    expect(errorTag(await db.exit(grantAgent("u1", "c5", only())))).toBe("InvalidInput");
    expect(errorTag(await db.exit(grantAgent("u1", "no-such-client", { all: true })))).toBe("NotFound");
    // A refused choice changes nothing.
    expect(await workspacesOf("u1", "c5")).toEqual([ws.id, ws2.id].sort());
  });

  it("authorizing again replaces the choice; a workspace dropped loses the agent's name there", async () => {
    await db.run(renameAgent(ilseThere, "c5", "Laptop"));
    await db.run(grantAgent("u1", "c5", only(ws.slug, ws3.slug)));
    expect(await workspacesOf("u1", "c5")).toEqual([ws.id, ws3.id].sort());
    await db.run(grantAgent("u1", "c5", only(ws.slug, ws2.slug)));
    expect((await db.run(connectedAgents(ilseThere))).find((a) => a.clientId === "c5")?.name).toBe("Agent c5");
  });

  it("grants nothing until the person allows, and a denial is not counted as connecting one", async () => {
    const clientId = await client("c7", { allowed: false });
    await db.run(grantAgent("u1", clientId, { all: true }));
    expect(await db.run(agentMembers("u1", clientId))).toEqual([]);
    expect((await db.run(connectedAgents(ilseThird))).map((a) => a.clientId)).not.toContain(clientId);
    await db.run(consent(clientId));
    expect(await workspacesOf("u1", clientId)).toContain(ws3.id);
  });

  it("ignores a binding to someone else's member", async () => {
    const clientId = await client("c8");
    await db.run(query((d) => d.insert(schema.agentAccess).values({ userId: "u1", clientId, allWorkspaces: false })));
    await db.run(query((d) => d.insert(schema.agentWorkspaces).values({ userId: "u1", clientId, memberId: otto.memberId })));
    expect(await db.run(agentMembers("u1", clientId))).toEqual([]);
    expect((await db.run(connectedAgents(otto))).map((a) => a.clientId)).not.toContain(clientId);
  });

  describe("disconnecting in one workspace", () => {
    it("takes only that workspace out; the agent keeps working in the others", async () => {
      // c5 works in ws and ws2.
      expect(await db.run(disconnectAgent(ilseThere, "c5"))).toEqual({ clientId: "c5" });
      expect(await workspacesOf("u1", "c5")).toEqual([ws.id]);
      expect(await refreshRevoked("c5")).toBe(false);
      expect(errorTag(await db.exit(disconnectAgent(ilseThere, "c5")))).toBe("NotFound");
    });

    it("ends the connection when it was the last workspace", async () => {
      expect(await db.run(disconnectAgent(ilse, "c5"))).toEqual({ clientId: "c5" });
      expect(await connected("u1", "c5")).toBe(false);
      expect(await refreshRevoked("c5")).toBe(true);
      for (const table of [schema.agentWorkspaces, schema.agentAccess]) {
        expect(await db.run(query((d) => d.select().from(table).where(eq(table.clientId, "c5"))))).toEqual([]);
      }
    });

    it("one covering all workspaces keeps the others it has now, but no longer later ones", async () => {
      // c6 covers all of Ilse's workspaces: ws, ws2 and ws3.
      await db.run(disconnectMemberAgent(ilse, ilse.memberId, "c6"));
      expect(await workspacesOf("u1", "c6")).toEqual([ws2.id, ws3.id].sort());
      const ws5 = await db.run(testWorkspace("agents-five"));
      await db.run(testMember(ws5.id, { email: "ilse@frontyr.example", name: "Ilse fifth", userId: "u1" }));
      expect(await workspacesOf("u1", "c6")).not.toContain(ws5.id);
    });

    it("an admin of one workspace cannot reach the agent's other workspaces", async () => {
      expect(errorTag(await db.exit(disconnectMemberAgent(ilse, ilseThere.memberId, "c6")))).toBe("NotFound");
      expect(await workspacesOf("u1", "c6")).toContain(ws2.id);
    });
  });
});
