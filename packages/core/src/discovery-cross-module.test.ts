import { expect, it } from "vitest";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";
import { contentHash } from "./snapshots.ts";
import { getKnowledge, writeKnowledge, verifyKnowledge } from "./knowledge.ts";
import { startDiscovery, submitChanges, resolveDiscovery, saveDiscoveryProposal, getDiscoveryProposal,
  finishDiscovery, getDiscoveryState } from "./discovery.ts";
import { applyDiscovery, configureDiscovery, reviewDiscovery } from "./discovery-apply.ts";
import { traceImpact } from "./impact.ts";

const db = await testDatabase();
const sha = "a".repeat(40);
const block = { title: "Access", type: "rule", content: "Account access requires a role", evidence: "direct",
  sources: [{ repository: "app", path: "access.ts", commit: sha }] } as const;

async function setup(name: string) {
  const workspace = await db.run(testWorkspace(name));
  const actor = await db.run(testMember(workspace.id, { name, email: name + "@demo.test", role: "admin" }));
  const create = (slug: string) => db.run(writeKnowledge(actor, {
    slug, title: slug, kind: "module", expectedRevision: 0, blocks: [{ ...block, title: slug }],
  }));
  const source = await create("access");
  await create("roles");
  const owner = await db.run(getKnowledge(actor, "roles"));
  const blockId = source.content.blocks[0]!.id;
  await db.run(configureDiscovery(actor, { repo: "app", branch: "main", expectedGeneration: 0 }));
  const { runId } = await db.run(startDiscovery(actor, { requestId: "link", repo: "app", branch: "main",
    target: { kind: "commit", sha }, purpose: "publish", scope: { kind: "module", slug: "access" }, comparison: "inventory" }));
  await db.run(submitChanges(actor, { runId, items: [], batchNo: 0, batchId: "b", seal: { count: 0, batches: 0, hash: contentHash([]) } }));
  const { taskIds } = await db.run(resolveDiscovery(actor, { runId, requestId: "e", decisions: [
    { workflowKey: "dependency", documentKey: "access", outcome: "update", origin: "existing", blockId,
      reason: "Role required for access", paths: ["access.ts"] },
  ] }));
  const save = (targetEntryId: string) => db.run(saveDiscoveryProposal(actor, { runId, requestId: "s", baseRevision: 1,
    title: "access", kind: "module", parent: null, documentKey: "access", taskIds: taskIds!, reasons: [],
    blocks: source.content.blocks, relationships: [{ blockId, targetEntryId, type: "requires", reason: "Role required for access" }] }));
  const review = async () => {
    const { proposalId } = await save(owner.entryId);
    await db.run(finishDiscovery(actor, { runId, requestId: "f", action: "finish", inventoryComplete: true }));
    const selection = { runId, proposalIds: [proposalId!], sha };
    const { reviewHash } = await db.run(reviewDiscovery(actor, selection));
    return { proposalId: proposalId!, apply: () => db.run(applyDiscovery(actor, { ...selection, reviewHash, requestId: "apply" })) };
  };
  return { actor, runId, owner, create, save, review };
}

it("allows only read-only cross-module targets that existed at run start in the same workspace", async () => {
  const { actor, runId, owner, create, save, review } = await setup("module");
  const foreign = await setup("foreign");
  await expect(save(foreign.owner.entryId)).rejects.toMatchObject({ _tag: "InvalidInput" });
  await create("later");
  await expect(save((await db.run(getKnowledge(actor, "later"))).entryId)).rejects.toMatchObject({ _tag: "InvalidInput" });
  expect(await db.run(getDiscoveryState(actor, { runId }))).toMatchObject({ entries: 1 });
  await expect(db.run(getDiscoveryState(actor, { runId, section: "entry", entryId: owner.entryId })))
    .rejects.toMatchObject({ _tag: "NotFound" });
  await expect(db.run(resolveDiscovery(actor, { runId, requestId: "outside", decisions: [
    { workflowKey: "scope", documentKey: "roles", outcome: "update", reason: "Change roles", paths: ["access.ts"] },
  ] }))).rejects.toMatchObject({ _tag: "InvalidInput" });
  const { apply } = await review();
  expect(await apply()).toMatchObject({ published: [{ slug: "access", revision: 2 }], checkpoint: null });
  expect(await db.run(getKnowledge(actor, "roles"))).toEqual(owner);
  expect(await db.run(traceImpact(actor, { entryIds: [owner.entryId] }))).toMatchObject({ results: [{ slug: "access" }] });
});

it("flags a changed external verification and aborts even without a content revision", async () => {
  const { actor, runId, owner, review } = await setup("stale");
  const { apply, proposalId } = await review();
  await db.run(verifyKnowledge(actor, "roles", 1, owner.revisions[0]!.content.blocks[0]!.id));
  expect(await db.run(getDiscoveryProposal(actor, { runId, proposalId }))).toMatchObject({
    baselineChanged: true, externalTargets: [{ slug: "roles", revision: 1, changed: true }],
  });
  await expect(apply()).rejects.toMatchObject({ _tag: "Conflict" });
  expect((await db.run(getKnowledge(actor, "access"))).latest).toBe(1);
});
