import { expect, it } from "vitest";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";
import { contentHash } from "./snapshots.ts";
import { getKnowledge, writeKnowledge, verifyKnowledge } from "./knowledge.ts";
import { getDiscoveryState, startDiscovery, submitChanges, resolveDiscovery, saveDiscoveryProposal, finishDiscovery, discardDiscoveryProposals } from "./discovery.ts";
import { applyDiscovery, configureDiscovery, reviewDiscovery } from "./discovery-apply.ts";

const db = await testDatabase();
const repo = "app", branch = "main", sha = "a".repeat(40);
const target = { kind: "commit", sha } as const;
const block = { title: "Access", type: "rule", content: "Admin", evidence: "direct", sources: [{ repository: repo, path: "access.ts", commit: sha }] } as const;
const document = { slug: "permissions", title: "Permissions", kind: "feature", expectedRevision: 0, blocks: [block] } as const;

async function prepare(name: string, existing = false) {
  const workspace = await db.run(testWorkspace(name));
  const person = await db.run(testMember(workspace.id, { name, email: name + "@demo.test", role: "admin" }));
  const actor = { ...person, viaAgent: true };
  const old = existing ? await db.run(writeKnowledge(person, document)) : null;
  await db.run(configureDiscovery(actor, { repo, branch, expectedGeneration: 0 }));
  const start = { requestId: "start", repo, branch, target, purpose: "publish", scope: { kind: "repository" }, comparison: "inventory" } as const;
  const { runId } = await db.run(startDiscovery(actor, start));
  await db.run(submitChanges(actor, { runId, items: [], batchNo: 0, batchId: "b", seal: { count: 0, batches: 0, hash: contentHash([]) } }));
  const id = old?.content.blocks[0]!.id;
  const assessment = await db.run(resolveDiscovery(actor, { runId, requestId: "d", decisions: [
    { workflowKey: "access", documentKey: document.slug, blockId: id, outcome: existing ? "update" : "missing", origin: "new", paths: ["access.ts"], reason: "Owner required" },
  ] }));
  const taskId = assessment.taskIds![0]!;
  const draft = await db.run(saveDiscoveryProposal(actor, { runId, requestId: "s", baseRevision: old?.revision ?? 0,
    title: document.title, kind: document.kind, parent: null, documentKey: document.slug, taskIds: [taskId], reasons: [{ taskId, blockIndex: 0 }],
    blocks: [{ ...block, id, content: "Owner" }] }));
  await db.run(finishDiscovery(actor, { runId, requestId: "finish", action: "finish", inventoryComplete: true }));
  const selection = { runId, proposalIds: [draft.proposalId!], sha };
  const review = await db.run(reviewDiscovery(actor, selection));
  return { actor, person, id, start, selection, input: { ...selection, reviewHash: review.reviewHash, requestId: "apply" } };
}

it("requires opt-in, reviewed commit and exact selection, retries one publication without duplicate revisions", async () => {
  const { actor, start, input, selection } = await prepare("publish");
  await expect(db.run(writeKnowledge(actor, document))).rejects.toMatchObject({ _tag: "NotAllowed" });
  await expect(db.run(startDiscovery(actor, { ...start, requestId: "pr", branch: "feature" }))).rejects.toMatchObject({ _tag: "Conflict" });
  await expect(db.run(applyDiscovery(actor, { ...input, sha: "b".repeat(40) }))).rejects.toMatchObject({ _tag: "Conflict" });
  await expect(db.run(applyDiscovery(actor, { ...input, reviewHash: "0".repeat(64) }))).rejects.toMatchObject({ _tag: "Conflict" });
  const result = await db.run(applyDiscovery(actor, input));
  expect(result).toMatchObject({ published: [{ slug: "permissions", revision: 1 }], checkpoint: sha });
  expect(await db.run(applyDiscovery(actor, input))).toEqual(result);
  await expect(db.run(discardDiscoveryProposals(actor, { ...selection, requestId: "discard" }))).rejects.toMatchObject({ _tag: "Conflict" });
  expect((await db.run(getKnowledge(actor, document.slug))).revisions).toHaveLength(1);
});

it("blocks a stale application on a new human verification even without a new revision", async () => {
  const { actor, person, input, id } = await prepare("verification", true);
  await db.run(verifyKnowledge(person, document.slug, 1, id!));
  await expect(db.run(applyDiscovery(actor, input))).rejects.toMatchObject({ _tag: "Conflict" });
  expect((await db.run(getKnowledge(actor, document.slug))).verified).toHaveLength(1);
});

it("tracks a moved citation for subsequent checks without changing the snapshot or verification", async () => {
  const workspace = await db.run(testWorkspace("rename"));
  const person = await db.run(testMember(workspace.id, { name: "admin", email: "rename@test.dev", role: "admin" }));
  const original = await db.run(writeKnowledge(person, document));
  await db.run(verifyKnowledge(person, document.slug, 1, original.content.blocks[0]!.id));
  const actor = { ...person, viaAgent: true };
  await db.run(configureDiscovery(actor, { repo, branch, expectedGeneration: 0 }));
  const head = "b".repeat(40);
  const start = { requestId: "rename", repo, branch, target: { kind: "commit", sha: head }, purpose: "publish",
    scope: { kind: "repository" }, comparison: "diff", base: sha } as const;
  const { runId } = await db.run(startDiscovery(actor, start));
  const items = [{ status: "renamed" as const, oldPath: "access.ts", path: "roles.ts" }];
  await db.run(submitChanges(actor, { runId, items, batchId: "batch", batchNo: 0, seal: { batches: 1, count: 1, hash: contentHash(items) } }));
  const page = await db.run(getDiscoveryState(actor, { runId, section: "tasks" })) as { items: { id: string }[] };
  await db.run(resolveDiscovery(actor, { runId, requestId: "resolve", decisions: [
    { taskId: page.items[0]!.id, outcome: "evidence_only", reason: "Role logic moved intact", paths: ["roles.ts"] },
  ] }));
  await db.run(finishDiscovery(actor, { runId, requestId: "finish", action: "finish", inventoryComplete: true }));
  const selection = { runId, proposalIds: [], includeMaintenance: true, sha: head };
  const { reviewHash } = await db.run(reviewDiscovery(actor, selection));
  expect(await db.run(applyDiscovery(actor, { ...selection, reviewHash, requestId: "apply" }))).toMatchObject({ checked: 1, checkpoint: null });
  const doc = await db.run(getKnowledge(actor, document.slug));
  expect(doc.revisions).toHaveLength(1);
  expect(doc.verified).toHaveLength(1);
  const followup = await db.run(startDiscovery(actor, { repo, branch, requestId: "next", scope: start.scope, target, comparison: "citations" }));
  expect(followup.sources?.items).toMatchObject([{ path: "roles.ts", sha: head }]);
});

it("rejects foreign reviews, non-admin configuration and stale policies", async () => {
  const { actor, selection, input } = await prepare("policy");
  const peer = await db.run(testMember(actor.workspaceId, { name: "peer", email: "peer@test.dev" }));
  const foreign = await db.run(testMember((await db.run(testWorkspace("other"))).id, { name: "other", email: "other@test.dev" }));
  await expect(db.run(reviewDiscovery(foreign, selection))).rejects.toMatchObject({ _tag: "NotFound" });
  await expect(db.run(configureDiscovery(peer, { repo, branch, expectedGeneration: 1 }))).rejects.toMatchObject({ _tag: "NotAllowed" });
  await expect(db.run(applyDiscovery(peer, input))).rejects.toMatchObject({ _tag: "NotAllowed" });
  await db.run(configureDiscovery(actor, { repo, branch: "next", expectedGeneration: 1 }));
  await expect(db.run(applyDiscovery(actor, input))).rejects.toMatchObject({ _tag: "Conflict" });
});

it("rejects bogus maintenance and a second concurrent remap of the same pinned source", async () => {
  const workspace = await db.run(testWorkspace("overlap"));
  const actor = await db.run(testMember(workspace.id, { name: "admin", email: "overlap@test.dev", role: "admin" }));
  await db.run(writeKnowledge(actor, document));
  await db.run(configureDiscovery(actor, { repo, branch, expectedGeneration: 0 }));
  const run = async (path: string, evidence = path) => {
    const { runId } = await db.run(startDiscovery(actor, { requestId: path.slice(0, -3), repo, branch, target, purpose: "publish",
      scope: { kind: "repository" }, comparison: "diff", base: "b".repeat(40) }));
    const items = [{ status: "renamed" as const, oldPath: "access.ts", path }];
    await db.run(submitChanges(actor, { runId, items, batchId: "batch", batchNo: 0, seal: { batches: 1, count: 1, hash: contentHash(items) } }));
    const page = await db.run(getDiscoveryState(actor, { runId, section: "tasks" })) as { items: { id: string }[] };
    await db.run(resolveDiscovery(actor, { runId, requestId: "resolve", decisions: [
      { taskId: page.items[0]!.id, outcome: "evidence_only", reason: "Moved", paths: [evidence] },
    ] }));
    await db.run(finishDiscovery(actor, { runId, requestId: "finish", action: "finish", inventoryComplete: true }));
    const selection = { runId, proposalIds: [], includeMaintenance: true, sha };
    const { reviewHash } = await db.run(reviewDiscovery(actor, selection));
    return { ...selection, reviewHash, requestId: "apply" };
  };
  await expect(run("bad.ts", "unrelated.ts")).rejects.toMatchObject({ _tag: "Conflict" });
  const a = await run("roles.ts"), b = await run("team.ts");
  const results = await Promise.allSettled([db.run(applyDiscovery(actor, a)), db.run(applyDiscovery(actor, b))]);
  expect(results.filter(x => x.status === "fulfilled")).toHaveLength(1);
});

it("prevents promotion of previews and checks the integration branch again after reconfiguration", async () => {
  const { actor, start } = await prepare("preview-only");
  for (const [requestId, target] of [
    ["ordinary", start.target], ["local", { kind: "working_tree", head: sha, fingerprint: "a".repeat(64) }],
  ] as const) {
    const { runId } = await db.run(startDiscovery(actor, { ...start, requestId, purpose: "preview", target,
      comparison: "diff", base: sha }));
    await db.run(submitChanges(actor, { runId, items: [], batchNo: 0, batchId: "b", seal: { count: 0, batches: 0, hash: contentHash([]) } }));
    await db.run(finishDiscovery(actor, { runId, requestId: "f", action: "finish", inventoryComplete: true,
      fingerprint: target.kind === "working_tree" ? target.fingerprint : undefined }));
    await expect(db.run(reviewDiscovery(actor, { runId, sha, proposalIds: [] }))).rejects.toMatchObject({ _tag: "Conflict" });
  }
});

it("applies a supported relationship alone, preserves block verification and exposes impact", async () => {
  const workspace = await db.run(testWorkspace("links"));
  const actor = await db.run(testMember(workspace.id, { name: "admin", email: "links@test.dev", role: "admin" }));
  const rule = await db.run(writeKnowledge(actor, document));
  await db.run(writeKnowledge(actor, { ...document, slug: "roles", title: "Roles" }));
  const owner = await db.run(getKnowledge(actor, "roles"));
  const blockId = rule.content.blocks[0]!.id;
  await db.run(verifyKnowledge(actor, document.slug, 1, blockId));
  await db.run(configureDiscovery(actor, { repo, branch, expectedGeneration: 0 }));
  const { runId } = await db.run(startDiscovery(actor, { requestId: "link", repo, branch, target, purpose: "publish",
    scope: { kind: "repository" }, comparison: "inventory" }));
  await db.run(submitChanges(actor, { runId, items: [], batchNo: 0, batchId: "b", seal: { count: 0, batches: 0, hash: contentHash([]) } }));
  const result = await db.run(resolveDiscovery(actor, { runId, requestId: "e", decisions: [
    { workflowKey: "dependency", documentKey: document.slug, outcome: "update", origin: "existing", blockId,
      reason: "Role required for access", paths: ["access.ts"] },
  ] }));
  const draft = await db.run(saveDiscoveryProposal(actor, { runId, requestId: "s", baseRevision: 1,
    title: document.title, kind: document.kind, parent: null, documentKey: document.slug, taskIds: result.taskIds!, reasons: [],
    blocks: rule.content.blocks, relationships: [{ blockId, targetEntryId: owner.entryId, type: "requires", reason: "Role required" }] }));
  await db.run(finishDiscovery(actor, { runId, requestId: "f", action: "finish", inventoryComplete: true }));
  const selection = { runId, proposalIds: [draft.proposalId!], sha };
  const { reviewHash } = await db.run(reviewDiscovery(actor, selection));
  await db.run(applyDiscovery(actor, { ...selection, reviewHash, requestId: "apply" }));
  const saved = await db.run(getKnowledge(actor, document.slug));
  expect(saved.verified).toHaveLength(1);
  expect(saved.revisions[0]!.content.blocks).toEqual(rule.content.blocks);
  const { traceImpact } = await import("./impact.ts");
  expect(await db.run(traceImpact(actor, { entryIds: [owner.entryId] }))).toMatchObject({ results: [{ slug: document.slug }] });
});
