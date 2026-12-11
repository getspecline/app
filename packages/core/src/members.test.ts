import type { Actor } from "@specline/contract";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken, session, user } from "./db/auth-schema.ts";
import { and, eq } from "drizzle-orm";
import { agentMembers, connectedAgents, grantAgent, recordAgentUse, renameAgent } from "./agents.ts";
import { query, schema } from "./db/index.ts";
import { changeRole, inviteMember, linkInvites, linkProvenInvites, listMembers, listTeam, removeMember } from "./members.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";
import { membership } from "./workspaces.ts";

const db = await testDatabase();

let ws: { id: string; slug: string };
let ilse: Actor;
let ana: Actor;

/** Links a member to the account they signed in as, as signing in does. */
const linkUser = (memberId: string, userId: string) =>
  query((d) => d.update(schema.members).set({ userId }).where(eq(schema.members.id, memberId)));

const outcome = async <A, E>(effect: Effect.Effect<A, E, any>) => {
  const exit = await db.exit(effect);
  if (Exit.isSuccess(exit)) return { ok: exit.value };
  const error = exit.cause.reasons.find((r) => r._tag === "Fail");
  return { error: error && "error" in error ? (error.error as { _tag: string; message: string }) : undefined };
};

beforeAll(async () => {
  ws = await db.run(testWorkspace("members"));
  [ilse, ana] = await db.run(
    Effect.all([
      testMember(ws.id, { email: "ilse@frontyr.example", name: "Ilse Brandt", role: "admin" }),
      testMember(ws.id, { email: "ana@frontyr.example", name: "Ana Silva", role: "member" }),
    ]),
  );
});

describe("listTeam", () => {
  it("lists members with their role and whether they have signed in", async () => {
    await db.run(query((d) => d.insert(user).values({ id: "u-ilse", name: "Ilse Brandt", email: "ilse@frontyr.example" })));
    await db.run(linkUser(ilse.memberId, "u-ilse"));
    const team = await db.run(listTeam(ilse));
    expect(team.map((m) => [m.name, m.role, m.joinedAt !== null])).toEqual([
      ["Ana Silva", "member", false],
      ["Ilse Brandt", "admin", true],
    ]);
    expect(team[0]!.invitedAt).toMatch(/^\d{4}-/);
  });
});

describe("inviteMember", () => {
  it("lets an admin invite someone, with a lower-cased email", async () => {
    const invited = await db.run(inviteMember(ilse, { email: "Zed@Frontyr.example", name: " Zed ", role: "member" }));
    expect(invited).toMatchObject({ email: "zed@frontyr.example", name: "Zed", role: "member", joinedAt: null });
  });

  it("refuses members, agents and an email that is already in the team", async () => {
    expect((await outcome(inviteMember(ana, { email: "x@frontyr.example", name: "X", role: "member" }))).error?._tag).toBe("NotAllowed");
    expect((await outcome(inviteMember({ ...ilse, viaAgent: true, clientName: "Claude Code" }, { email: "x@frontyr.example", name: "X", role: "member" }))).error?._tag).toBe("NotAllowed");
    expect((await outcome(inviteMember(ilse, { email: "ANA@frontyr.example", name: "Ana", role: "member" }))).error?._tag).toBe("InvalidInput");
  });
});

describe("linking invites to accounts", () => {
  let elsewhere: { id: string; slug: string };
  let elsewhereAdmin: Actor;
  const userOf = async (memberId: string) =>
    (await db.run(query((d) => d.select({ userId: schema.members.userId }).from(schema.members).where(eq(schema.members.id, memberId)))))[0]!.userId;
  const account = (id: string, email: string, emailVerified: boolean) =>
    db.run(query((d) => d.insert(user).values({ id, name: id, email, emailVerified })));

  beforeAll(async () => {
    elsewhere = await db.run(testWorkspace("members-linking"));
    elsewhereAdmin = await db.run(testMember(elsewhere.id, { email: "root@linking.example", name: "Root", role: "admin" }));
  });

  it("linkInvites links every unlinked active invite with that email, in any letter case, across workspaces", async () => {
    const here = await db.run(inviteMember(ilse, { email: "kim@frontyr.example", name: "Kim", role: "member" }));
    const there = await db.run(testMember(elsewhere.id, { email: "kim@frontyr.example", name: "Kim there" }));
    // One row per workspace and email, so the linked and the removed invite are in workspaces of their own.
    const taken = await db.run(testMember((await db.run(testWorkspace("members-taken"))).id, { email: "kim@frontyr.example", name: "Kim taken", userId: "u-other" }));
    const gone = await db.run(testMember((await db.run(testWorkspace("members-gone"))).id, { email: "kim@frontyr.example", name: "Kim gone" }));
    await db.run(query((d) => d.update(schema.members).set({ removedAt: new Date() }).where(eq(schema.members.id, gone.memberId))));

    expect(await db.run(linkInvites("u-kim", "Kim@Frontyr.Example"))).toBe(2);
    expect(await userOf(here.id)).toBe("u-kim");
    expect(await userOf(there.memberId)).toBe("u-kim");
    expect(await userOf(taken.memberId)).toBe("u-other");
    expect(await userOf(gone.memberId)).toBeNull();
    expect(await db.run(linkInvites("u-kim", "kim@frontyr.example"))).toBe(0);
  });

  it("at sign-up, links only a proven email: verified, or unverified when trusted", async () => {
    const lee = await db.run(testMember(ws.id, { email: "lee@frontyr.example", name: "Lee" }));
    // Never for an unverified email when unverified emails are not trusted.
    expect(await db.run(linkProvenInvites({ id: "u-lee", email: "lee@frontyr.example", emailVerified: false }, { trustUnverifiedEmails: false }))).toBe(0);
    expect(await userOf(lee.memberId)).toBeNull();
    expect(await db.run(linkProvenInvites({ id: "u-lee", email: "lee@frontyr.example", emailVerified: false }, { trustUnverifiedEmails: true }))).toBe(1);
    expect(await userOf(lee.memberId)).toBe("u-lee");

    const max = await db.run(testMember(ws.id, { email: "max@frontyr.example", name: "Max" }));
    expect(await db.run(linkProvenInvites({ id: "u-max", email: "max@frontyr.example", emailVerified: true }, { trustUnverifiedEmails: false }))).toBe(1);
    expect(await userOf(max.memberId)).toBe("u-max");
  });

  it("inviteMember links at once to an existing account whose email is verified", async () => {
    await account("u-noa", "Noa@frontyr.example", true);
    const noa = await db.run(inviteMember(ilse, { email: "noa@frontyr.example", name: "Noa", role: "member" }, { trustUnverifiedEmails: false }));
    expect(await userOf(noa.id)).toBe("u-noa");
    expect(noa.joinedAt).not.toBeNull();
    expect((await db.run(membership("u-noa", ws.slug)))?.memberId).toBe(noa.id);
  });

  it("inviteMember never links an existing account with an unverified email, unless trusted", async () => {
    await account("u-oli", "oli@frontyr.example", false);
    const untrusted = await db.run(inviteMember(ilse, { email: "oli@frontyr.example", name: "Oli", role: "member" }, { trustUnverifiedEmails: false }));
    expect(await userOf(untrusted.id)).toBeNull();
    expect(untrusted.joinedAt).toBeNull();
    // Without the option, the same: unverified emails are not trusted by default.
    const byDefault = await db.run(inviteMember(elsewhereAdmin, { email: "oli@frontyr.example", name: "Oli there", role: "member" }));
    expect(await userOf(byDefault.id)).toBeNull();

    await account("u-pat", "pat@frontyr.example", false);
    const trusted = await db.run(inviteMember(ilse, { email: "pat@frontyr.example", name: "Pat", role: "member" }, { trustUnverifiedEmails: true }));
    expect(await userOf(trusted.id)).toBe("u-pat");
  });
});

describe("changeRole", () => {
  it("lets an admin change a role, but always keeps one admin", async () => {
    expect((await db.run(changeRole(ilse, ana.memberId, "admin"))).role).toBe("admin");
    expect((await db.run(changeRole(ilse, ana.memberId, "member"))).role).toBe("member");
    const last = await outcome(changeRole(ilse, ilse.memberId, "member"));
    expect(last.error?._tag).toBe("NotAllowed");
    expect(last.error?.message).toContain("admin");
    expect((await outcome(changeRole(ana, ilse.memberId, "member"))).error?._tag).toBe("NotAllowed");
  });

  it("refuses a member that does not exist", async () => {
    expect((await outcome(changeRole(ilse, "00000000-0000-0000-0000-000000000000", "admin"))).error?._tag).toBe("NotFound");
  });
});

describe("removeMember", () => {
  it("removes a member: they leave the team and can no longer act in it, but can be invited again", async () => {
    const zed = { id: (await db.run(testMember(ws.id, { email: "zed2@frontyr.example", name: "Zed Two", role: "member" }))).memberId };
    await db.run(query((d) => d.insert(user).values({ id: "u-zed2", name: "Zed Two", email: "zed2@frontyr.example" })));
    await db.run(linkUser(zed.id, "u-zed2"));
    await db.run(query((d) => d.insert(session).values({ id: "s-zed2", token: "s-zed2", userId: "u-zed2", expiresAt: new Date(Date.now() + 3600_000), updatedAt: new Date() })));

    await db.run(removeMember(ilse, zed.id));
    expect((await db.run(listTeam(ilse))).some((m) => m.id === zed.id)).toBe(false);
    expect((await db.run(listMembers(ilse))).some((m) => m.id === zed.id)).toBe(false);
    expect(await db.run(membership("u-zed2", ws.slug))).toBeNull();
    // Their sessions stay: the account may be in other workspaces, and every request looks up the
    // membership again, which a removed member no longer has.
    expect(await db.run(query((d) => d.select().from(session).where(eq(session.userId, "u-zed2"))))).toHaveLength(1);
    expect((await outcome(removeMember(ilse, zed.id))).error?._tag).toBe("NotFound");

    const back = await db.run(inviteMember(ilse, { email: "zed2@frontyr.example", name: "Zed Again", role: "admin" }));
    expect(back).toMatchObject({ id: zed.id, name: "Zed Again", role: "admin" });
    expect((await db.run(membership("u-zed2", ws.slug)))?.memberId).toBe(zed.id);
    await db.run(removeMember(ilse, zed.id));
  });

  it("does not remove the last admin, not even themselves", async () => {
    const result = await outcome(removeMember(ilse, ilse.memberId));
    expect(result.error?._tag).toBe("NotAllowed");
    expect((await outcome(removeMember(ana, ilse.memberId))).error?._tag).toBe("NotAllowed");
  });

  it("lets an admin remove themselves when another admin remains", async () => {
    const other = await db.run(testMember(ws.id, { email: "boss@frontyr.example", name: "Boss", role: "admin" }));
    await db.run(removeMember(other, other.memberId));
    expect((await db.run(listTeam(ilse))).some((m) => m.id === other.memberId)).toBe(false);
  });
});

describe("removeMember with the same account in two workspaces", () => {
  const later = new Date(Date.now() + 3600_000);
  let here: Actor;
  let there: Actor;
  let thereAdmin: Actor;
  let other: { id: string; slug: string };

  beforeAll(async () => {
    other = await db.run(testWorkspace("members-other"));
    thereAdmin = await db.run(testMember(other.id, { email: "boss@other.example", name: "Boss", role: "admin" }));
    here = await db.run(testMember(ws.id, { email: "pia@frontyr.example", name: "Pia", userId: "u-pia" }));
    there = await db.run(testMember(other.id, { email: "pia@other.example", name: "Pia elsewhere", userId: "u-pia" }));
    const now = new Date();
    await db.run(
      query(async (d) => {
        await d.insert(user).values({ id: "u-pia", name: "Pia", email: "pia@frontyr.example" });
        await d.insert(session).values({ id: "s-pia", token: "s-pia", userId: "u-pia", expiresAt: later, updatedAt: now });
        for (const id of ["pia-here", "pia-there"]) {
          await d.insert(oauthClient).values({ id, clientId: id, name: "Claude Code", redirectUris: ["http://127.0.0.1/cb"] });
          await d.insert(oauthConsent).values({ id: `consent-${id}`, clientId: id, userId: "u-pia", scopes: ["openid"], createdAt: now, updatedAt: now });
          await d.insert(oauthRefreshToken).values({ id: `r-${id}`, token: `r-${id}`, clientId: id, userId: "u-pia", expiresAt: later, createdAt: now, scopes: ["openid"] });
          await d.insert(oauthAccessToken).values({ id: `a-${id}`, token: `a-${id}`, clientId: id, userId: "u-pia", expiresAt: later, createdAt: now, scopes: ["openid"] });
        }
      }),
    );
    await db.run(grantAgent("u-pia", "pia-here", { all: false, workspaces: [ws.slug] }));
    await db.run(grantAgent("u-pia", "pia-there", { all: false, workspaces: [other.slug] }));
    await db.run(renameAgent(there, "pia-there", "Laptop"));
    await db.run(recordAgentUse(there, "pia-there"));
  });

  const revoked = async (clientId: string) => {
    const rows = [];
    for (const table of [oauthRefreshToken, oauthAccessToken]) {
      rows.push(...(await db.run(query((d) => d.select({ revoked: table.revoked }).from(table).where(and(eq(table.userId, "u-pia"), eq(table.clientId, clientId)))))));
    }
    return rows.map((r) => r.revoked !== null);
  };

  it("ends the agents bound there, and leaves the same account's membership, sessions and agent elsewhere untouched", async () => {
    await db.run(removeMember(thereAdmin, there.memberId));

    // There: the agent is gone with its consent, binding, name and last use, and its tokens are revoked.
    expect(await db.run(agentMembers("u-pia", "pia-there"))).toEqual([]);
    expect(await db.run(query((d) => d.select().from(oauthConsent).where(eq(oauthConsent.id, "consent-pia-there"))))).toEqual([]);
    expect(await revoked("pia-there")).toEqual([true, true]);
    for (const table of [schema.agentWorkspaces, schema.agentNames, schema.agentUsage]) {
      expect(await db.run(query((d) => d.select().from(table).where(eq(table.memberId, there.memberId))))).toEqual([]);
    }

    // Here: still a member, still signed in, the agent still works.
    expect((await db.run(membership("u-pia", ws.slug)))?.memberId).toBe(here.memberId);
    expect(await db.run(query((d) => d.select().from(session).where(eq(session.userId, "u-pia"))))).toHaveLength(1);
    expect(await db.run(agentMembers("u-pia", "pia-here"))).toEqual([expect.objectContaining({ memberId: here.memberId })]);
    expect((await db.run(connectedAgents(here))).map((a) => a.clientId)).toEqual(["pia-here"]);
    expect(await revoked("pia-here")).toEqual([false, false]);
  });

  it("re-inviting and removing again does not reach the other workspace either", async () => {
    await db.run(inviteMember(thereAdmin, { email: "pia@other.example", name: "Pia again", role: "member" }));
    await db.run(removeMember(thereAdmin, there.memberId));
    expect(await db.run(query((d) => d.select().from(session).where(eq(session.userId, "u-pia"))))).toHaveLength(1);
    expect(await db.run(agentMembers("u-pia", "pia-here"))).toEqual([expect.objectContaining({ memberId: here.memberId })]);
  });
});
