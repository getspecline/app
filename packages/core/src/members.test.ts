import type { Actor } from "@specline/contract";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import { user } from "./db/auth-schema.ts";
import { eq } from "drizzle-orm";
import { query, schema } from "./db/index.ts";
import { changeRole, inviteMember, listMembers, listTeam, removeMember } from "./members.ts";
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
  it("removes a member: they leave the team and can no longer sign in, but can be invited again", async () => {
    const zed = { id: (await db.run(testMember(ws.id, { email: "zed2@frontyr.example", name: "Zed Two", role: "member" }))).memberId };
    await db.run(query((d) => d.insert(user).values({ id: "u-zed2", name: "Zed Two", email: "zed2@frontyr.example" })));
    await db.run(linkUser(zed.id, "u-zed2"));

    await db.run(removeMember(ilse, zed.id));
    expect((await db.run(listTeam(ilse))).some((m) => m.id === zed.id)).toBe(false);
    expect((await db.run(listMembers(ilse))).some((m) => m.id === zed.id)).toBe(false);
    expect(await db.run(membership("u-zed2", ws.slug))).toBeNull();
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
