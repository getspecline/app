import * as Effect from "effect/Effect";
import { contentHash } from "./snapshots.ts";
import { driftWarnings, flagRegression, recordDiscoveryDrift } from "./drift.ts";
import { query, schema, transaction } from "./db/index.ts";
import { configureDiscovery, reviewDiscovery, applyDiscovery } from "./discovery-apply.ts";
import { traceImpact } from "./impact.ts";
import { readContext, searchContext } from "./context.ts";
import { startDiscovery, submitChanges, resolveDiscovery, saveDiscoveryProposal, finishDiscovery, getDiscoveryState } from "./discovery.ts";
import { expect, it } from "vitest";
import type { KnowledgeWrite } from "@specline/contract";
import { getKnowledge, verifyKnowledge, writeKnowledge } from "./knowledge.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();
async function member(slug: string) {
  const ws = await db.run(testWorkspace(slug));
  return db.run(testMember(ws.id, { name: slug, email: slug + "@example.com", role: "admin" }));
}
const draft: KnowledgeWrite = {
  slug: "invites", title: "Invitations", kind: "feature", expectedRevision: 0,
  blocks: ["Role", "Path", "Label", "Unchanged"].map(title => ({
    title, type: "rule", content: "Admin", evidence: "direct",
    sources: [{ repository: "app", path: "roles.ts", commit: "abc1234" }],
  })),
};

it("checks which human verifications survive a version change", async () => {
  const actor = await member("baseline");
  const prior = await db.run(writeKnowledge(actor, draft));
  const [role, path, label, same] = prior.content.blocks;
  for (const b of prior.content.blocks) await db.run(verifyKnowledge(actor, draft.slug, 1, b.id));
  await db.run(writeKnowledge(actor, { ...draft, expectedRevision: 1, blocks: [
    { ...role!, content: "Owner" },
    { ...path!, sources: [{ ...path!.sources[0]!, path: "membership.ts" }] },
    { ...label!, title: "Renamed" },
    same!,
  ] }));
  const current = await db.run(getKnowledge(actor, draft.slug));
  expect(current.verified.map(v => v.blockId)).toEqual([same!.id]);
  expect(current.revisions).toHaveLength(2);
});

it("archives invalidated checks atomically, distinguishes copy edits and keeps regressions open for people", async () => {
  const a = await member("drift"), other = await member("unrelated");
  await db.run(writeKnowledge(other, draft));
  const initial = await db.run(writeKnowledge(a, draft));
  for (const b of initial.content.blocks) await db.run(verifyKnowledge(a, draft.slug, 1, b.id));
  const prior = await db.run(writeKnowledge(a, { ...draft, title: "Access", expectedRevision: 1, blocks: initial.content.blocks }));
  const entryId = (await db.run(getKnowledge(a, draft.slug))).entryId;
  const sha = "a".repeat(40);
  const agent = { ...a, viaAgent: true, clientName: "Discovery" };
  await db.run(configureDiscovery(agent, { repo: "app", branch: "main", expectedGeneration: 0 }));
  const { runId } = await db.run(startDiscovery(agent, { purpose: "publish",
    requestId: "start", repo: "app", branch: "main", comparison: "inventory", scope: { kind: "repository" },
    target: { kind: "commit", sha },
  }));
  await db.run(submitChanges(a, { runId, items: [], batchNo: 0, batchId: "a", seal: { count: 0, batches: 0, hash: contentHash([]) } }));
  const { taskIds } = await db.run(resolveDiscovery(a, { runId, requestId: "resolve",
    decisions: prior.content.blocks.slice(0, 3).map((b, i) => ({
      workflowKey: "access" + i, documentKey: draft.slug, blockId: b.id, outcome: "update", origin: "new", behaviorChanged: i === 0,
      reason: ["Owner required", "Correct citation", "Clarify terminology"][i]!, paths: ["owners.ts"],
    })) }));
  const [role, path, label, same] = prior.content.blocks;
  const blocks = [
    { ...role!, content: "Owner", sources: [{ repository: "app", path: "owners.ts", commit: sha }] },
    { ...path!, sources: [{ repository: "app", path: "owners.ts", commit: sha }] },
    { ...label!, content: "Administrator", sources: [{ repository: "app", path: "owners.ts", commit: sha }] },
    same!,
  ];
  const save = await db.run(saveDiscoveryProposal(a, { runId, requestId: "proposal", documentKey: draft.slug, parent: null,
    kind: draft.kind, title: prior.content.title, baseRevision: 2, taskIds: taskIds!, blocks,
    reasons: taskIds!.map((taskId, blockIndex) => ({ taskId, blockIndex })) }));
  await db.run(finishDiscovery(a, { action: "finish", runId, requestId: "finish", inventoryComplete: true }));
  const state = await db.run(getDiscoveryState(a, { runId, section: "entry", entryId }));
  const verified = (state as { entry: { verified: unknown[] } }).entry.verified;
  const history = () => db.run(query(db => db.select().from(schema.verificationHistory)));
  expect(await history()).toEqual([]);
  const failHistory = () => db.run(transaction(Effect.gen(function* () {
    const next = yield* writeKnowledge(a, { ...draft, title: prior.content.title, blocks, expectedRevision: 2 }, { discovery: true });
    const applied = { entryId, runId, proposalId: crypto.randomUUID(), verified, prior: prior.content, content: next.content, revision: next.revision };
    yield* recordDiscoveryDrift(a, applied);
  })));
  await expect(failHistory()).rejects.toMatchObject({ _tag: "InvalidInput" });
  expect((await db.run(getKnowledge(a, draft.slug))).verified).toHaveLength(4);
  const selection = { runId, sha, proposalIds: [save.proposalId!] };
  const review = await db.run(reviewDiscovery(agent, selection));
  const input = { ...selection, reviewHash: review.reviewHash, requestId: "publish" };
  const first = await db.run(applyDiscovery(agent, input));
  expect(await db.run(applyDiscovery(agent, input))).toEqual(first);
  expect(first).toMatchObject({ published: [{ slug: draft.slug, revision: 3 }] });
  const archived = await history();
  expect(archived).toHaveLength(3);
  expect(archived.filter(r => r.status === "archived")).toHaveLength(2);
  const active = archived.find(r => r.status === "changed")!;
  expect(active).toMatchObject({ verifiedRevision: 1, changedRevision: 3, verifierId: a.memberId,
    verifiedHash: contentHash(role), taskId: taskIds![0], proposalId: save.proposalId });
  const doc = await db.run(getKnowledge(a, draft.slug));
  expect(doc.verified.map(v => v.blockId)).toEqual([same!.id]);
  expect(doc.warnings).toMatchObject([{ id: active.id, blockId: role!.id, status: "changed", reason: "Owner required" }]);
  expect((await db.run(searchContext(a, draft.slug, 1))).results[0]?.warnings).toEqual(doc.warnings);
  expect((await db.run(readContext(a, draft.slug, 3))).blocks[0]?.warnings).toEqual(doc.warnings);
  expect((await db.run(traceImpact(a, { entryIds: [entryId] }))).roots[0]?.warnings).toEqual(doc.warnings);
  expect((await db.run(driftWarnings(other, [draft.slug]))).size).toBe(0);
  await expect(db.run(flagRegression(other, draft.slug, 1, active.id))).rejects.toMatchObject({ _tag: "NotFound" });
  await expect(db.run(flagRegression({ ...a, viaAgent: true }, draft.slug, 3, active.id))).rejects.toMatchObject({ _tag: "NotAllowed" });
  await expect(db.run(flagRegression(a, draft.slug, 2, active.id))).rejects.toMatchObject({ _tag: "Conflict" });
  await db.run(flagRegression(a, draft.slug, 3, active.id));
  const flagged = await db.run(getKnowledge(a, draft.slug));
  expect(flagged.warnings).toMatchObject([{ status: "possible_regression" }]);
  expect(flagged.verified).toEqual(doc.verified);
  expect(flagged.revisions).toEqual(doc.revisions);
  await db.run(verifyKnowledge(a, draft.slug, 3, role!.id));
  expect((await db.run(getKnowledge(a, draft.slug))).warnings).toEqual([]);
  expect((await history()).find(r => r.id === active.id)).toMatchObject({ status: "confirmed", reviewerId: a.memberId });
});

it("reports each checked source independently of the original citation and subsequent content changes", async () => {
  const a = await member("checks");
  const original = await db.run(writeKnowledge(a, { ...draft, blocks: [{ ...draft.blocks[0]!, sources: [
    { repository: "app", path: "roles.ts", commit: "a".repeat(40) },
    { repository: "ios", path: "roles.ts", commit: "a".repeat(40) },
  ] }] }));
  const block = original.content.blocks[0]!;
  await db.run(verifyKnowledge(a, draft.slug, 1, block.id));
  const repo = "app", branch = "main", sha = "b".repeat(40);
  await db.run(configureDiscovery(a, { repo, branch, expectedGeneration: 0 }));
  const { runId } = await db.run(startDiscovery(a, { requestId: "rename", repo, branch,
    target: { kind: "commit", sha }, purpose: "publish", scope: { kind: "repository" }, comparison: "diff", base: "a".repeat(40) }));
  const items = [{ status: "renamed" as const, oldPath: "roles.ts", path: "owners.ts" }];
  await db.run(submitChanges(a, { runId, items, batchId: "batch", batchNo: 0, seal: { batches: 1, count: 1, hash: contentHash(items) } }));
  const page = await db.run(getDiscoveryState(a, { runId, section: "tasks" })) as { items: { id: string }[] };
  await db.run(resolveDiscovery(a, { runId, requestId: "resolve", decisions: [
    { taskId: page.items[0]!.id, outcome: "evidence_only", reason: "Role unchanged", paths: ["owners.ts"] },
  ] }));
  await db.run(finishDiscovery(a, { runId, requestId: "finish", action: "finish", inventoryComplete: true }));
  const selection = { runId, proposalIds: [], includeMaintenance: true, sha };
  const { reviewHash } = await db.run(reviewDiscovery(a, selection));
  expect((await db.run(getKnowledge(a, draft.slug))).checks).toEqual([]);
  await db.run(applyDiscovery(a, { ...selection, reviewHash, requestId: "apply" }));
  const check = { blockId: block.id, repository: "app", path: "owners.ts", originalPath: "roles.ts", commit: sha };
  const doc = await db.run(getKnowledge(a, draft.slug));
  expect(doc.checks).toMatchObject([check]);
  expect(doc.verified).toHaveLength(1);
  expect(doc.warnings).toEqual([]);
  expect((await db.run(readContext(a, draft.slug, 1))).blocks[0]).toMatchObject({ sources: block.sources, checks: [check] });
  expect((await db.run(searchContext(a, draft.slug, 1))).results[0]?.checks).toMatchObject([check]);
  await db.run(writeKnowledge(a, { ...draft, expectedRevision: 1, blocks: [{ ...block, content: "Admin or Owner" }] }));
  expect((await db.run(getKnowledge(a, draft.slug))).checks).toEqual([]);
});
