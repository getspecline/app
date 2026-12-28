import { expect, it } from "vitest";
import type { Actor, KnowledgeRelationship, KnowledgeWrite } from "@specline/contract";
import { readContext, searchContext } from "./context.ts";
import { traceImpact } from "./impact.ts";
import { getKnowledge, verifyKnowledge, writeKnowledge } from "./knowledge.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();
async function member(name: string) {
  const ws = await db.run(testWorkspace(name));
  return db.run(testMember(ws.id, { name, email: name + "@example.com" }));
}
const create = (actor: Actor, slug: string, extra?: Partial<KnowledgeWrite>) =>
  db.run(writeKnowledge(actor, { slug, expectedRevision: 0, title: slug, kind: "feature",
    blocks: [{ title: "Rule", type: "rule", evidence: "direct", content: "Admin",
      sources: [{ repository: "project", path: slug + ".ts", commit: "a".repeat(40) }] }], ...extra }));
type Saved = Awaited<ReturnType<typeof create>>;
const link = (owner: Saved, target: Saved, type: KnowledgeRelationship["type"] = "requires"): KnowledgeRelationship =>
  ({ targetEntryId: target.entryId, type, blockId: owner.content.blocks[0]!.id, reason: owner.slug + " uses " + target.slug });
const revise = (actor: Actor, owner: Saved, extra: Partial<KnowledgeWrite>, lifecycle?: "removed" | "active" | "deprecated") =>
  db.run(writeKnowledge(actor, { slug: owner.slug, expectedRevision: owner.revision, title: owner.content.title,
    kind: owner.content.kind, blocks: owner.content.blocks, ...extra }, lifecycle ? { discovery: true, lifecycle } : undefined));

it("starts from read_context IDs, discovers incoming rules and both sides of triggers, preserving alternative paths", async () => {
  const a = await member("walk");
  const rule = await create(a, "rule");
  const invite = await create(a, "invite");
  const edit = await create(a, "edit");
  const accept = await create(a, "accept");
  await revise(a, invite, { relationships: [link(invite, rule), link(invite, accept, "triggers")] });
  await revise(a, edit, { relationships: [link(edit, rule, "governed_by")] });
  await revise(a, accept, { relationships: [link(accept, edit)] });
  await revise(a, rule, { relationships: [link(rule, edit)] });
  await db.run(verifyKnowledge(a, "invite", 2, invite.content.blocks[0]!.id));
  const owner = await db.run(readContext(a, "rule", 2));
  expect(owner.entryId).toBe(rule.entryId);
  const trace = (id: string, depth: 1 | 2 = 1, limit = 30) => db.run(traceImpact(a, { entryIds: [id, id], depth, limit }));
  const direct = await trace(owner.entryId);
  expect(direct.roots).toHaveLength(1);
  expect(direct.results.map(n => n.slug)).toEqual(["invite", "edit"]);
  expect(direct.results[0]!.paths[0]!.steps[0]).toMatchObject({
    blockVerified: true, type: "requires", status: "supported", direction: "incoming", revision: 2,
    source: { path: "invite.ts" }, blockId: invite.content.blocks[0]!.id,
  });
  const deep = await trace(owner.entryId, 2);
  expect(deep.results.map(n => n.slug)).toEqual(["invite", "edit", "accept"]);
  expect(deep.results[2]!.paths.map(p => p.steps.map(s => s.direction))).toEqual([
    ["incoming", "outgoing"], ["incoming", "incoming"],
  ]);
  expect((await trace(accept.entryId)).results.map(n => n.slug)).toEqual(["invite"]);
  expect((await trace(invite.entryId)).results.map(n => n.slug)).toEqual(["accept"]);
  const clipped = await trace(owner.entryId, 2, 1);
  expect(clipped.truncated).toBe(true);
  expect(clipped.results).toHaveLength(1);
});

it("keeps stale evidence visible, stops propagation, and never promotes navigation links", async () => {
  const a = await member("stale");
  const rule = await create(a, "rule");
  const invite = await create(a, "invite");
  const accept = await create(a, "accept");
  const other = await create(a, "related", { relatedSlugs: [rule.slug] });
  const saved = await revise(a, invite, { relationships: [link(invite, rule)] });
  await revise(a, accept, { relationships: [link(accept, saved)] });
  await revise(a, saved, { blocks: [{ ...saved.content.blocks[0]!, content: "Changed" }] });
  const trace = await db.run(traceImpact(a, { entryIds: [rule.entryId, other.entryId], depth: 2 }));
  expect(trace.unlinked).toEqual([other.entryId]);
  expect(trace.results.map(r => r.slug)).toEqual(["invite"]);
  expect(trace.results[0]!.paths[0]!.steps[0]!.status).toBe("stale");
});

it("hides removed search candidates before ranking, keeps children and surfaces broken references", async () => {
  const a = await member("retired");
  const rule = await create(a, "secret-rule");
  const invite = await create(a, "invite", { parentSlug: rule.slug });
  await revise(a, invite, { relationships: [link(invite, rule)] }, "deprecated");
  const removed = await revise(a, rule, {}, "removed");
  const semantic = await db.run(searchContext(a, "Admin", 1, async (_, passages) => {
    expect(passages).toHaveLength(1);
    expect(passages[0]!.heading).toBe("invite / Rule");
    return [1];
  }));
  expect(semantic.results[0]).toMatchObject({ entryId: invite.entryId, lifecycle: "deprecated" });
  expect((await db.run(searchContext(a, rule.slug, 1))).mode).not.toBe("exact");
  expect((await db.run(searchContext(a, "Admin", 5))).results.map(n => n.slug)).toEqual(["invite"]);
  expect((await db.run(searchContext(a, rule.slug, 1, undefined, true))).results[0]?.lifecycle).toBe("removed");
  expect((await db.run(readContext(a, rule.slug, removed.revision))).lifecycle).toBe("removed");
  expect((await db.run(traceImpact(a, { entryIds: [invite.entryId] }))).results[0]?.paths[0]?.steps[0]?.status)
    .toBe("removed_target");
  await revise(a, removed, {}, "active");
  expect((await db.run(traceImpact(a, { entryIds: [invite.entryId] }))).results).toEqual([]);
});

it("rejects foreign IDs even in mixed requests and bounds traversal at the core boundary", async () => {
  const a = await member("own"), b = await member("other");
  const local = await create(a, "rule"), foreign = await create(b, "rule");
  expect((await db.run(getKnowledge(a, "rule"))).entryId).toBe(local.entryId);
  await expect(db.run(traceImpact(a, { entryIds: [local.entryId, foreign.entryId] }))).rejects.toMatchObject({ _tag: "NotFound" });
  for (const opts of [{ entryIds: [] }, { limit: 31 }, { depth: 3 as 2 }]) {
    await expect(db.run(traceImpact(a, { entryIds: [local.entryId], ...opts }))).rejects.toMatchObject({ _tag: "InvalidInput" });
  }
});

it("reports inferred paths for inspection without extending them and caps alternate explanations", async () => {
  const a = await member("optional");
  const rule = await create(a, "rule");
  const invite = await create(a, "invite", { blocks: Array.from({ length: 5 }, (_, i) => ({
    title: "Rule " + i, type: "rule" as const, evidence: "inferred" as const, content: "Admin",
    sources: [{ repository: "project", path: "invite.ts", commit: "a".repeat(40) }],
  })) });
  const accept = await create(a, "accept");
  await revise(a, invite, { relationships: invite.content.blocks.map(b => ({ ...link(invite, rule), blockId: b.id })) });
  await revise(a, accept, { relationships: [link(accept, invite)] });
  const result = await db.run(traceImpact(a, { entryIds: [rule.entryId], depth: 2 }));
  expect(result.results.map(n => n.slug)).toEqual(["invite"]);
  expect(result.results[0]!.paths).toHaveLength(4);
  expect(result.results[0]!.paths.every(p => p.steps[0]!.status === "uncertain")).toBe(true);
  expect(result.truncated).toBe(true);
});

it("combines supported direct links with ranked search candidates, keeping roots and stale evidence distinct", async () => {
  const a = await member("ranking");
  const rule = await create(a, "rule");
  const dependent = await create(a, "dependent");
  const stale = await create(a, "stale");
  await revise(a, dependent, { relationships: [link(dependent, rule)] });
  const changed = await revise(a, stale, { relationships: [link(stale, rule)] });
  await revise(a, changed, { blocks: [{ ...changed.content.blocks[0]!, content: "Changed" }] });
  const fallback = await Promise.all(["a", "b", "c", "d"].map(s => create(a, s)));
  const input = { entryIds: [rule.entryId], searchEntryIds: [rule.entryId, stale.entryId, dependent.entryId, ...fallback.map(r => r.entryId)] };
  const result = await db.run(traceImpact(a, input));
  expect(result.shortlist?.map(r => [r.slug, r.supported, r.searchRank, r.root])).toEqual([
    ["dependent", true, 3, false], ["rule", false, 1, true], ["stale", false, 2, false],
    ["a", false, 4, false], ["b", false, 5, false],
  ]);
  expect(result.displaced).toEqual([]);
  const narrow = await db.run(traceImpact(a, { ...input, searchEntryIds: fallback.map(r => r.entryId), limit: 2 }));
  expect(narrow.shortlist?.map(r => r.slug)).toEqual(["dependent", "a"]);
  expect(narrow.displaced).toEqual([fallback[1]!.entryId]);
  const foreign = await create(await member("elsewhere-ranking"), "private");
  await expect(db.run(traceImpact(a, { ...input, searchEntryIds: [foreign.entryId] }))).rejects.toMatchObject({ _tag: "NotFound" });
});
