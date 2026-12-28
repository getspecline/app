import { expect, it } from "vitest";
import type { KnowledgeWrite } from "@specline/contract";
import { graphHealth } from "./graph-health.ts";
import { getKnowledge, writeKnowledge } from "./knowledge.ts";
import { weakReasonMatch } from "./knowledge-graph.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();
const member = async (slug: string) => db.run(testMember((await db.run(testWorkspace(slug))).id,
  { name: slug, email: slug + "@example.test" }));
const page = (slug: string): KnowledgeWrite => ({
  slug, title: slug, expectedRevision: 0, kind: "feature",
  blocks: [{ title: "Access", type: "rule", content: "An active role is required.", evidence: "direct",
    sources: [{ repository: "app", path: "roles.ts", commit: "abc1234" }] }],
});

it("uses unique terms and treats a 40% match as sufficient to omit an advisory", () => {
  const block = page("rule").blocks[0]!;
  expect(weakReasonMatch(block, "Active role needs staff permission")).toBe(false);
  expect(weakReasonMatch(block, "Active active active needs staff permission")).toBe(true);
  expect(weakReasonMatch(block, "Too short")).toBe(false);
});

it("warns without changing evidence, isolates workspaces and prioritizes structural issues before paging", async () => {
  const actor = await member("checks");
  const save = (input: KnowledgeWrite) => db.run(writeKnowledge(actor, input));
  const target = await save(page("roles"));
  const first = await save(page("invites"));
  const block = first.content.blocks[0]!;
  const link = { type: "requires" as const, targetEntryId: target.entryId, blockId: block.id,
    reason: "Exporting invoices depends on cleared transactions." };
  const draft = { ...page("invites"), blocks: first.content.blocks, expectedRevision: 1, relationships: [link] };
  const written = await save(draft);
  expect(written.relationshipWarnings).toMatchObject([{ issue: "weak_reason_match", blockId: block.id }]);
  expect(written.content.relationships).toMatchObject([link]);
  const second = await save({ ...page("rules"), blocks: [{ ...page("rules").blocks[0]!, evidence: "inferred" }] });
  await save({ ...page("rules"), expectedRevision: 1, blocks: second.content.blocks,
    relationships: [{ ...link, blockId: second.content.blocks[0]!.id }] });
  const result = await db.run(graphHealth(actor, { limit: 1 }));
  expect(result).toMatchObject({ entries: 3, owners: 2, relationships: 2, total: 2, nextOffset: 1,
    counts: { uncertain: 1, weak_reason_match: 1 }, items: [{ slug: "rules", issue: "uncertain" }] });
  expect(await db.run(graphHealth(actor, { limit: 1, offset: 1 }))).toMatchObject({
    nextOffset: null, items: [{ slug: "invites", issue: "weak_reason_match" }] });
  expect((await db.run(getKnowledge(actor, "invites"))).latest).toBe(2);
  expect(await db.run(graphHealth(await member("empty"), {}))).toMatchObject({ total: 0, entries: 0, items: [] });
  await expect(db.run(graphHealth(actor, { limit: 51 }))).rejects.toMatchObject({ _tag: "InvalidInput" });
  await save({ ...page("invites"), expectedRevision: 2, blocks: [{ ...block, content: "Members can request access." }] });
  expect((await db.run(graphHealth(actor, {}))).counts).toMatchObject({ stale: 1, weak_reason_match: 0 });
  await db.run(writeKnowledge(actor, { ...page("roles"), expectedRevision: 1, blocks: target.content.blocks },
    { discovery: true, lifecycle: "removed" }));
  expect((await db.run(graphHealth(actor, {}))).counts).toMatchObject({ removed_target: 2, stale: 0, uncertain: 0 });
});
