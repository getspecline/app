import { expect, it } from "vitest";
import { readContext, searchContext } from "./context.ts";
import { moveKnowledge, writeKnowledge } from "./knowledge.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();
async function member(slug: string) {
  const ws = await db.run(testWorkspace(slug));
  return db.run(testMember(ws.id, { name: slug, email: slug + "@example.com" }));
}
const block = (title: string, content: string) => ({
  title, content, type: "rule" as const, evidence: "inferred" as const, sources: [],
});
const root = {
  slug: "payments", title: "Payments", kind: "module" as const, expectedRevision: 0,
  blocks: [block("Overview", "Money movement")],
};

it("scopes current passages before scoring, groups siblings and refreshes paths after moves", async () => {
  const a = await member("context-owner");
  const b = await member("context-private");
  await db.run(writeKnowledge(b, { ...root, slug: "secret", blocks: [block("Private", "Confidential")] }));
  await db.run(writeKnowledge(a, root));
  await db.run(writeKnowledge(a, { ...root, slug: "wires", parentSlug: "payments", title: "Wires",
    blocks: [block("Limits", "Daily cap"), block("Timing", "After approval")] }));
  const r = await db.run(searchContext(a, "transfer", 2, async (_, passages) => {
    expect(passages).toHaveLength(3);
    expect(passages[1]).toMatchObject({ heading: "Payments / Wires / Limits", topics: "Limits | Timing" });
    return [0.2, 0.6, 0.9];
  }));
  expect(r.results.map(x => x.slug)).toEqual(["wires", "payments"]);
  expect(r.results[0]?.heading).toBe("Timing");
  expect((await db.run(searchContext(a, "confidential", 5))).results).toEqual([]);
  await expect(db.run(readContext(a, "secret", 1))).rejects.toMatchObject({ _tag: "NotFound" });
  await db.run(moveKnowledge(a, "wires", null, "payments"));
  const moved = await db.run(searchContext(a, r.results[0]!.key, 1));
  expect(moved.results[0]?.path).toEqual(["Wires"]);
  expect(moved.mode).toBe("exact");
  const fallback = await db.run(searchContext(a, "approvals", 5, async () => null));
  expect(fallback.mode).toBe("fulltext");
  expect(fallback.results[0]?.heading).toBe("Timing");
});

it("pages complete blocks, rejects stale refs and excludes old text", async () => {
  const a = await member("context-revisions");
  const saved = await db.run(writeKnowledge(a, { ...root, blocks: [
    block("First", "Obsolete " + "a".repeat(15000)), block("Second", "b".repeat(15000))] }));
  const first = await db.run(readContext(a, root.slug, 1));
  expect(first.nextOffset).toBe(1);
  expect((await db.run(readContext(a, root.slug, 1, undefined, 1))).blocks[0]?.title).toBe("Second");
  await expect(db.run(readContext(a, root.slug, 1, "wrong"))).rejects.toMatchObject({ _tag: "InvalidInput" });
  await db.run(writeKnowledge(a, { ...root, expectedRevision: saved.revision }));
  await expect(db.run(readContext(a, root.slug, 1))).rejects.toMatchObject({ _tag: "InvalidInput" });
  expect((await db.run(searchContext(a, "obsolete", 5))).results).toHaveLength(0);
});
