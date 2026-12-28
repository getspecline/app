import { describe, expect, it } from "vitest";
import type { KnowledgeWrite } from "@specline/contract";
import { getKnowledge, writeKnowledge, verifyKnowledge, listKnowledge, moveKnowledge } from "./knowledge.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";
import { contentHash } from "./snapshots.ts";

const db = await testDatabase();
async function member(slug: string) {
  const ws = await db.run(testWorkspace(slug));
  return db.run(testMember(ws.id, { name: slug, email: slug + "@example.com" }));
}
const draft: KnowledgeWrite = {
  slug: "invite",
  expectedRevision: 0,
  title: "Invitations",
  kind: "feature",
  blocks: [
    {
      title: "Access",
      type: "rule",
      content: "Admin",
      evidence: "direct",
      sources: [{ repository: "app", path: "src/a.ts", commit: "abc1234" }],
    },
    { title: "Expiry", type: "unknown", content: "Unknown", evidence: "unknown", sources: [] },
  ],
};
describe("knowledge", () => {
  it("rejects duplicate sibling creates even with concurrent writers and different slugs", async () => {
    const actor = await member("siblings");
    await db.run(writeKnowledge(actor, draft));
    const results = await Promise.allSettled(["Access rules", " ACCESS-rules "].map((title, i) =>
      db.run(writeKnowledge(actor, { ...draft, title, slug: "rules-" + i, parentSlug: draft.slug })),
    ));
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find(result => result.status === "rejected")?.reason).toMatchObject({ _tag: "Conflict" });
    expect(await db.run(listKnowledge(actor))).toHaveLength(2);
  });
  it("moves subtrees without changing content, rejects cycles, stale moves and links outside a workspace", async () => {
    const actor = await member("tree");
    const other = await member("isolated");
    await db.run(writeKnowledge(other, { ...draft, slug: "private" }));
    const create = (slug: string, parentSlug: string | null, relatedSlugs?: string[]) =>
      db.run(writeKnowledge(actor, { ...draft, slug, title: slug, parentSlug, relatedSlugs }));
    await create("access", null);
    await create("roles", "access");
    const child = await create("assignments", "roles", ["access"]);
    await db.run(verifyKnowledge(actor, child.slug, 1, child.content.blocks[0]!.id));
    await expect(create("bad", "private")).rejects.toThrow();
    await expect(create("bad", null, ["private"])).rejects.toThrow();
    await expect(db.run(moveKnowledge(actor, "access", "assignments", null))).rejects.toThrow();
    await expect(db.run(moveKnowledge(actor, "access", "access", null))).rejects.toThrow();
    await db.run(moveKnowledge(actor, "roles", null, "access"));
    await expect(db.run(moveKnowledge(actor, "roles", "access", "access"))).rejects.toThrow();
    await expect(db.run(writeKnowledge(actor, { ...draft, slug: "roles", expectedRevision: 1, parentSlug: "access" }))).rejects.toThrow();
    expect(await db.run(getKnowledge(actor, child.slug))).toMatchObject({
      parentSlug: "roles", latest: 1, relatedSlugs: ["access"], verified: [{ mine: true }],
    });
    expect(await db.run(listKnowledge(actor))).toHaveLength(3);
  });
  it("sorts object keys but preserves array order", () => {
    expect(contentHash({ b: 2, a: 1 })).toBe(contentHash({ a: 1, b: 2 }));
    expect(contentHash([1, 2])).not.toBe(contentHash([2, 1]));
  });
  it("rolls back malformed evidence and prevents workspace or agent verification", async () => {
    const a = await member("first"),
      b = await member("second");
    await expect(db.run(writeKnowledge(a, { ...draft, blocks: [{ ...draft.blocks[0]!, sources: [] }] }))).rejects.toThrow();
    expect(await db.run(listKnowledge(a))).toEqual([]);
    const r = await db.run(writeKnowledge(a, draft));
    const id = r.content.blocks[0]!.id;
    expect(await db.run(listKnowledge(b))).toEqual([]);
    await expect(db.run(getKnowledge(b, draft.slug))).rejects.toThrow();
    await expect(db.run(verifyKnowledge(b, draft.slug, 1, id))).rejects.toThrow();
    await expect(db.run(verifyKnowledge({ ...a, viaAgent: true }, draft.slug, 1, id))).rejects.toThrow();
    expect((await db.run(getKnowledge(a, draft.slug))).verified).toEqual([]);
  });
  it("only lets the verifier undo their own current verification", async () => {
    const a = await member("undo");
    const b = await db.run(testMember(a.workspaceId, { name: a.name, email: "other@example.com" }));
    const first = await db.run(writeKnowledge(a, draft));
    const id = first.content.blocks[0]!.id;
    await db.run(verifyKnowledge(a, draft.slug, 1, id));
    expect((await db.run(getKnowledge(b, draft.slug))).verified[0]?.mine).toBe(false);
    for (const actor of [b, { ...a, viaAgent: true }]) {
      await expect(db.run(verifyKnowledge(actor, draft.slug, 1, id, false))).rejects.toThrow();
    }
    await expect(db.run(verifyKnowledge(a, draft.slug, 2, id, false))).rejects.toThrow();
    expect((await db.run(getKnowledge(a, draft.slug))).verified[0]?.mine).toBe(true);
    await db.run(verifyKnowledge(a, draft.slug, 1, id, false));
    expect((await db.run(getKnowledge(a, draft.slug))).verified).toEqual([]);
  });
  it("allows only one concurrent edit of the same revision", async () => {
    const actor = await member("concurrent");
    const first = await db.run(writeKnowledge(actor, draft));
    const edits = await Promise.allSettled(
      ["One", "Two"].map((title) =>
        db.run(writeKnowledge(actor, { ...draft, title, blocks: first.content.blocks, expectedRevision: 1 })),
      ),
    );
    expect(edits.filter((e) => e.status === "fulfilled")).toHaveLength(1);
    expect(edits.find((e) => e.status === "rejected")?.reason).toMatchObject({ _tag: "Conflict" });
    const latest = await db.run(getKnowledge(actor, draft.slug));
    expect(latest.latest).toBe(2);
    expect((await db.run(listKnowledge(actor)))[0]?.updatedAt).toBe(latest.revisions[0]!.at);
  });
  it("keeps unchanged approvals through reorder, rejects duplicate IDs and stale writes", async () => {
    const a = await member("third");
    const first = await db.run(writeKnowledge(a, draft));
    const [one, two] = first.content.blocks;
    for (const b of first.content.blocks) await db.run(verifyKnowledge(a, draft.slug, 1, b.id));
    const update = { ...draft, expectedRevision: 1, blocks: first.content.blocks };
    expect((await db.run(writeKnowledge(a, update))).revision).toBe(1);
    await expect(db.run(writeKnowledge(a, { ...update, blocks: [one!, one!] }))).rejects.toThrow();
    await db.run(writeKnowledge(a, { ...update, blocks: [two!, one!] }));
    expect((await db.run(getKnowledge(a, draft.slug))).verified).toHaveLength(2);
    await expect(db.run(writeKnowledge(a, update))).rejects.toThrow();
    await db.run(writeKnowledge(a, { ...update, expectedRevision: 2, blocks: [two!, { ...one!, content: "Admins only" }] }));
    const read = await db.run(getKnowledge(a, draft.slug));
    expect(read.verified.map((v) => v.blockId)).toEqual([two!.id]);
    expect(read.revisions).toHaveLength(3);
    expect(read.revisions[2]!.content).toEqual(first.content);
  });
});
