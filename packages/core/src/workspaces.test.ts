import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";
import { query, schema } from "./db/index.ts";
import { removeMember } from "./members.ts";
import { createWorkspace, ensureDemoMember, membership, membershipsOf, renameWorkspace } from "./workspaces.ts";

const db = await testDatabase();

const tag = async <A, E>(effect: Effect.Effect<A, E, any>) => {
  const exit = await db.exit(effect);
  if (Exit.isSuccess(exit)) return undefined;
  const reason = exit.cause.reasons.find((r) => r._tag === "Fail");
  return reason && "error" in reason ? (reason.error as { _tag: string })._tag : undefined;
};

const ada = { id: "user-ada", name: "Ada Lovelace", email: "Ada@Example.com" };

describe("createWorkspace", () => {
  it("makes the workspace and its first admin, the account that made it", async () => {
    const made = await db.run(createWorkspace(ada, "Acme Payments"));
    expect(made.workspace).toMatchObject({ slug: "acme-payments", name: "Acme Payments" });
    expect(made).toMatchObject({ name: "Ada Lovelace", role: "admin" });
    expect(await db.run(membership(ada.id, "acme-payments"))).toMatchObject({ memberId: made.memberId, role: "admin" });
  });

  it("gives a second workspace with the same name its own address", async () => {
    const again = await db.run(createWorkspace(ada, "Acme Payments"));
    expect(again.workspace.slug).toBe("acme-payments-2");
    expect((await db.run(membershipsOf(ada.id))).map((m) => m.workspace.slug)).toEqual(["acme-payments", "acme-payments-2"]);
  });

  it("refuses an empty name, and steps around addresses the app uses itself", async () => {
    expect(await tag(createWorkspace(ada, "   "))).toBe("InvalidInput");
    expect((await db.run(createWorkspace(ada, "Settings"))).workspace.slug).toBe("settings-2");
    expect((await db.run(createWorkspace(ada, "!!!"))).workspace.slug).toBe("workspace");
  });
});

describe("createWorkspace at the same moment", () => {
  it("gives two workspaces made at once with the same name their own addresses", async () => {
    const made = await Promise.all(Array.from({ length: 4 }, () => db.run(createWorkspace(ada, "Race"))));
    expect(made.map((m) => m.workspace.slug).sort()).toEqual(["race", "race-2", "race-3", "race-4"]);
  });
});

describe("membership", () => {
  it("is null for a stranger, a removed member and an unknown workspace", async () => {
    const ws = await db.run(testWorkspace("lookups"));
    const admin = await db.run(testMember(ws.id, { email: "admin@example.com", name: "Admin", role: "admin" }));
    const gone = await db.run(testMember(ws.id, { email: "gone@example.com", name: "Gone", userId: "user-gone" }));
    await db.run(testMember(ws.id, { email: "in@example.com", name: "In", userId: "user-in" }));
    expect(await db.run(membership("user-in", "lookups"))).toMatchObject({ name: "In", role: "member" });
    expect(await db.run(membership("user-gone", "lookups"))).toMatchObject({ memberId: gone.memberId });
    await db.run(removeMember(admin, gone.memberId));
    expect(await db.run(membership("user-gone", "lookups"))).toBeNull();
    expect(await db.run(membershipsOf("user-gone"))).toEqual([]);
    expect(await db.run(membership("user-out", "lookups"))).toBeNull();
    expect(await db.run(membership("user-in", "nowhere"))).toBeNull();
  });
});

describe("renameWorkspace", () => {
  it("lets an admin rename it and keeps the address", async () => {
    const ws = await db.run(testWorkspace("rename-me"));
    const admin = await db.run(testMember(ws.id, { email: "a@example.com", name: "A", role: "admin" }));
    const member = await db.run(testMember(ws.id, { email: "m@example.com", name: "M" }));
    expect(await db.run(renameWorkspace(admin, "  New Name  "))).toMatchObject({ slug: "rename-me", name: "New Name" });
    expect(await tag(renameWorkspace(member, "Mine"))).toBe("NotAllowed");
    expect(await tag(renameWorkspace({ ...admin, viaAgent: true, clientName: "Claude Code" }, "Agent's"))).toBe("NotAllowed");
    expect(await tag(renameWorkspace(admin, ""))).toBe("InvalidInput");
  });
});

describe("ensureDemoMember", () => {
  const demo = { email: "demo@specline.local", name: "Demo User", role: "admin" as const };
  const rowsFor = (email: string) =>
    query((d) =>
      d
        .select({ workspace: schema.workspaces.slug, name: schema.workspaces.name, role: schema.members.role })
        .from(schema.members)
        .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.members.workspaceId))
        .where(eq(schema.members.email, email)),
    );

  it("puts the demo member in a Demo workspace the first time, and only once", async () => {
    await db.run(ensureDemoMember(demo));
    await db.run(ensureDemoMember(demo));
    expect(await db.run(rowsFor(demo.email))).toEqual([{ workspace: "demo", name: "Demo", role: "admin" }]);
  });

  it("leaves things alone when a workspace already has a member with the demo email", async () => {
    const ws = await db.run(testWorkspace("has-demo"));
    await db.run(testMember(ws.id, { email: "other-demo@specline.local", name: "Demo User", role: "admin" }));
    await db.run(ensureDemoMember({ ...demo, email: "other-demo@specline.local" }));
    expect(await db.run(rowsFor("other-demo@specline.local"))).toEqual([{ workspace: "has-demo", name: "has-demo", role: "admin" }]);
  });

  it("never joins a workspace at `demo` that someone else made, and makes its own instead", async () => {
    // A database of its own: here nobody has run the demo sign-in yet, and `demo` is someone else's.
    const fresh = await testDatabase();
    // Creating one named "Demo" steps around the address; one made at `demo` before it was reserved still can be there.
    expect((await fresh.run(createWorkspace(ada, "Demo"))).workspace.slug).toBe("demo-2");
    const theirs = await fresh.run(testWorkspace("demo"));
    await fresh.run(testMember(theirs.id, { email: "eve@example.com", name: "Eve", role: "admin", userId: "user-eve" }));
    await fresh.run(ensureDemoMember(demo));
    await fresh.run(ensureDemoMember(demo));
    const rows = await fresh.run(rowsFor(demo.email));
    expect(rows).toEqual([{ workspace: "demo-3", name: "Demo", role: "admin" }]);
    const inTheirs = await fresh.run(query((d) => d.select({ email: schema.members.email }).from(schema.members).where(eq(schema.members.workspaceId, theirs.id))));
    expect(inTheirs).toEqual([{ email: "eve@example.com" }]);
  });
});
