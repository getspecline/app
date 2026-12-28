import { expect, it } from "vitest";
import { type DiscoveryChange, type StartDiscovery, SubmitChanges } from "@specline/contract";
import * as Schema from "effect/Schema";
import { resolveDiscovery, saveDiscoveryProposal, getDiscoveryProposal, discardDiscoveryProposals, startDiscovery, finishDiscovery, getDiscoveryState, submitChanges } from "./discovery.ts";
import { moveKnowledge, writeKnowledge, verifyKnowledge } from "./knowledge.ts";
import { contentHash } from "./snapshots.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();
async function member(name: string, workspaceId?: string) {
  const id = workspaceId ?? (await db.run(testWorkspace(name))).id;
  return db.run(testMember(id, { name, email: name + "@test.dev" }));
}
const start: StartDiscovery = { repo: "app", branch: "main", scope: { kind: "repository" },
  requestId: "test", target: { kind: "commit", sha: "a".repeat(40) }, comparison: "citations" };
const seal = (items: DiscoveryChange[], batches = 1) => ({ batches, count: items.length, hash: contentHash(items) });
const source = (path: string, commit = "abc1234", repository = "app") => ({ path, commit, repository });
const draft = { slug: "permissions", title: "Permissions", kind: "module" as const, expectedRevision: 0,
  blocks: [{ title: "Role", type: "rule" as const, content: "Admin", evidence: "direct" as const,
    sources: [source("a.ts"), source("b.ts"), source("other.ts", "abc1234", "other")] }] };

it("isolates workspaces, allows peer reads, and handles concurrent starts and pause/resume retries", async () => {
  const a = await member("start"), peer = await member("peer", a.workspaceId), other = await member("elsewhere");
  const [first, retry] = await Promise.all([db.run(startDiscovery(a, start)), db.run(startDiscovery(a, start))]);
  const { runId } = first!;
  expect(retry).toEqual(first);
  await expect(db.run(startDiscovery(a, { ...start, branch: "feature" }))).rejects.toMatchObject({ _tag: "Conflict" });
  const second = await db.run(startDiscovery(a, { ...start, requestId: "parallel" }));
  expect(second.runId).not.toBe(runId);
  await expect(db.run(getDiscoveryState(other, { runId }))).rejects.toMatchObject({ _tag: "NotFound" });
  const pause = { runId, action: "pause" as const, requestId: "p" };
  await expect(db.run(finishDiscovery(peer, pause))).rejects.toMatchObject({ _tag: "NotAllowed" });
  await db.run(finishDiscovery(a, pause));
  expect(await db.run(getDiscoveryState(peer, { runId }))).toMatchObject({ status: "paused" });
  const resume = { resumeRunId: runId, requestId: "r", target: start.target };
  await expect(db.run(startDiscovery(a, { ...resume, target: { kind: "commit", sha: "b".repeat(40) } }))).rejects.toMatchObject({ _tag: "Conflict" });
  expect(await db.run(startDiscovery(a, resume))).toMatchObject({ status: "collecting" });
  await db.run(finishDiscovery(a, pause));
  expect(await db.run(getDiscoveryState(a, { runId }))).toMatchObject({ status: "collecting" });
  await db.run(finishDiscovery(a, { ...pause, requestId: "c", action: "cancel" }));
  await expect(db.run(startDiscovery(a, { ...resume, requestId: "r2" }))).rejects.toMatchObject({ _tag: "Conflict" });
  expect(await db.run(getDiscoveryState(a, { runId: second.runId }))).toMatchObject({ status: "collecting" });
});

it("groups citations by path and SHA, pins old revisions, detects moves and merges reasons", async () => {
  const a = await member("sources"), other = await member("foreign");
  await db.run(writeKnowledge(other, draft));
  const owner = await db.run(writeKnowledge(a, draft));
  const child = { ...draft, slug: "roles", title: "Roles", parentSlug: draft.slug,
    blocks: [{ ...draft.blocks[0]!, sources: [source("a.ts", "fedcba9")] }] };
  await db.run(writeKnowledge(a, child));
  const { runId } = await db.run(startDiscovery(a, start));
  expect(await db.run(getDiscoveryState(a, {}))).toMatchObject({ repositories: ["app", "other"] });
  const state = () => db.run(getDiscoveryState(a, { runId }));
  expect(await state()).toMatchObject({ groups: 3, entries: 2, baselineChanged: false });
  await db.run(moveKnowledge(a, child.slug, null, draft.slug));
  expect(await state()).toMatchObject({ baselineChanged: true });
  const src = await db.run(getDiscoveryState(a, { runId, section: "sources" }));
  const items = (src as {items: {path:string;groupId:string}[]}).items.map(({ path, groupId }) =>
    ({ path, groupId, status: "modified" as const }));
  await db.run(verifyKnowledge(a, draft.slug, 1, owner.content.blocks[0]!.id));
  await db.run(writeKnowledge(a, { ...draft, expectedRevision: 1, title: "Changed" }));
  const batch = { runId, batchId: "b", batchNo: 0, items };
  await expect(db.run(submitChanges(a, { ...batch, items: items.slice(1), seal: seal(items.slice(1)) }))).rejects.toMatchObject({ _tag: "InvalidInput" });
  const result = await db.run(submitChanges(a, { ...batch, seal: seal(items) }));
  expect(result.taskCount).toBe(2);
  const t = await db.run(getDiscoveryState(a, { runId, section: "tasks" }));
  const tasks = (t as {items:{finding:{block:{entryId:string;slug:string};reasons:unknown[]}}[]}).items;
  const match = tasks.find(t => t.finding.block.slug === draft.slug)!.finding;
  expect(match.reasons).toHaveLength(2);
  expect(await db.run(getDiscoveryState(a, { runId, section: "entry", entryId: match.block.entryId })))
    .toMatchObject({ entry: { content: { title: "Permissions" }, verified: [] } });
});

it("seals ordered batches once, rolls back a bad digest, handles rename, addition, retries and missing batches", async () => {
  const a = await member("diff");
  await db.run(writeKnowledge(a, draft));
  const { runId } = await db.run(startDiscovery(a, { ...start, comparison: "diff", base: "b".repeat(40) }));
  const first: DiscoveryChange[] = [{ path: "c.ts", oldPath: "a.ts", status: "renamed" }];
  const rest: DiscoveryChange[] = Array.from({ length: 100 }, (_, i) => ({ path: i + ".ts", status: "added" }));
  const second = { runId, batchNo: 1, batchId: "second", items: rest, seal: seal([...first, ...rest], 2) };
  expect((await db.run(submitChanges(a, second))).missing).toEqual([0]);
  const batch = { runId, batchNo: 0, batchId: "first", items: first, seal: second.seal };
  await expect(db.run(submitChanges(a, { ...batch, seal: seal([...rest, ...first], 2) }))).rejects.toMatchObject({ _tag: "InvalidInput" });
  const [r, repeated] = await Promise.all([db.run(submitChanges(a, batch)), db.run(submitChanges(a, batch))]);
  expect(r).toEqual(repeated);
  expect(r.taskCount).toBe(101);
  await expect(db.run(submitChanges(a, { ...batch, items: [] }))).rejects.toMatchObject({ _tag: "Conflict" });
  const page = await db.run(getDiscoveryState(a, { runId, section: "tasks" }));
  expect(page).toMatchObject({ total: 101, items: expect.arrayContaining([expect.objectContaining({ finding: expect.objectContaining({ block: expect.anything() }) })]) });
  const cursor = (page as { nextCursor: string }).nextCursor;
  await expect(db.run(getDiscoveryState(a, { runId, section: "sources", cursor }))).rejects.toMatchObject({ _tag: "InvalidInput" });
});

it("accepts an empty diff and rejects unsafe paths or oversized batches", async () => {
  const a = await member("empty");
  const { runId } = await db.run(startDiscovery(a, { ...start, comparison: "diff", base: "b".repeat(40) }));
  const batch = { runId, batchId: "b", batchNo: 0, items: [], seal: seal([], 0) };
  expect(await db.run(submitChanges(a, batch))).toMatchObject({ taskCount: 0 });
  for (const path of [".env", "test/.env.local", "../evil", "/app", "a/../b", "C:\\bad", "https://user:pass@host"]) {
    expect(Schema.is(SubmitChanges)({ ...batch, items: [{ path, status: "added" }] })).toBe(false);
  }
  expect(Schema.is(SubmitChanges)({ ...batch, items: Array(101).fill({ path: "a", status: "added" }) })).toBe(false);
});

it("serializes the final batch and seal without duplicating tasks", async () => {
  const a = await member("race");
  const { runId } = await db.run(startDiscovery(a, { ...start, comparison: "diff", base: "b".repeat(40) }));
  const items: DiscoveryChange[] = [{ path: "new.ts", status: "added" }];
  const finish = { runId, batchId: "seal", batchNo: 1, items: [], seal: seal(items) };
  const [, result] = await Promise.all([
    db.run(submitChanges(a, { runId, batchId: "last", batchNo: 0, items })),
    db.run(submitChanges(a, finish)),
  ]);
  if (result.missing) await db.run(submitChanges(a, { ...finish, batchId: "seal2" }));
  expect(await db.run(getDiscoveryState(a, { runId }))).toMatchObject({ status: "analyzing", taskCount: 1 });
});

it("returns the first 100 source groups on start and binds the remaining page to the pinned run", async () => {
  const a = await member("many");
  for (let i = 0; i < 6; i++) {
    await db.run(writeKnowledge(a, { ...draft, slug: "entry-" + i, title: "Entry " + i,
      blocks: [{ ...draft.blocks[0]!, sources: Array.from({ length: 20 }, (_, j) => source(i + "/" + j + ".ts")) }] }));
  }
  const { runId, sources } = await db.run(startDiscovery(a, start));
  expect(sources?.items).toHaveLength(100);
  const page = await db.run(getDiscoveryState(a, { runId, section: "sources", cursor: sources!.nextCursor! }));
  expect(page).toMatchObject({ total: 120, nextCursor: null });
  expect((page as { items: unknown[] }).items).toHaveLength(20);
});

it("pins two changes to one document, deduplicates questions and retains the original after verification and edits", async () => {
  const a = await member("preview"), other = await member("outsider");
  const original = await db.run(writeKnowledge(a, { ...draft, blocks: Array.from({ length: 10 }, (_, i) =>
    ({ ...draft.blocks[0]!, title: "Rule " + i, sources: [source(i < 2 ? "role.ts" : "other.ts")] })) }));
  const { runId } = await db.run(startDiscovery(a, { ...start, comparison: "diff", base: "b".repeat(40) }));
  const items = [{ path: "role.ts", status: "modified" as const }];
  await db.run(submitChanges(a, { runId, items, batchId: "b", batchNo: 0, seal: seal(items) }));
  const finish = () => db.run(finishDiscovery(a, { runId, requestId: "finish", action: "finish" }));
  await expect(finish()).rejects.toMatchObject({ _tag: "Conflict" });
  const result = await db.run(getDiscoveryState(a, { runId, section: "tasks" }));
  const tasks = (result as { items: { id: string; finding: { block: { blockId: string } } }[] }).items;
  const decisions = tasks.map(t => ({ taskId: t.id, outcome: "update" as const, paths: ["role.ts"], reason: "Role changed",
    question: { key: "ios", text: "Does iOS enforce this?" } }));
  const resolve = { runId, requestId: "r", decisions };
  await expect(db.run(resolveDiscovery(a, { ...resolve, decisions: [{ ...decisions[0]!, blockId: "foreign" }] })))
    .rejects.toMatchObject({ _tag: "InvalidInput" });
  await db.run(resolveDiscovery(a, resolve));
  await expect(finish()).rejects.toMatchObject({ _tag: "Conflict" });
  const blocks = original.content.blocks.map((b, i) => i < 2 ? { ...b, content: "Owner" } : b);
  const save = { runId, requestId: "s", baseRevision: 1, parent: null, documentKey: draft.slug, blocks,
    title: draft.title, kind: draft.kind, taskIds: tasks.map(t => t.id),
    reasons: tasks.map(t => ({ blockIndex: blocks.findIndex(b => b.id === t.finding.block.blockId), taskId: t.id })) };
  for (const bad of [blocks.slice(0, 9), [...blocks].reverse(), blocks.map((b, i) => i === 3 ? { ...b, content: "Rewrite" } : b)]) {
    await expect(db.run(saveDiscoveryProposal(a, { ...save, blocks: bad }))).rejects.toMatchObject({ _tag: "InvalidInput" });
  }
  const saved = await db.run(saveDiscoveryProposal(a, save));
  expect(await db.run(saveDiscoveryProposal(a, save))).toEqual(saved);
  const proposalId = saved.proposalId!;
  const read = (actor = a) => db.run(getDiscoveryProposal(actor, { runId, proposalId }));
  await expect(read(other)).rejects.toMatchObject({ _tag: "NotFound" });
  const first = await read();
  expect(first.diff).toHaveLength(2);
  expect(first.baselineChanged).toBe(false);
  await db.run(verifyKnowledge(a, draft.slug, 1, blocks[0]!.id));
  expect((await read()).baselineChanged).toBe(true);
  await db.run(writeKnowledge(a, { ...draft, expectedRevision: 1, title: "New title" }));
  expect((await read()).diff).toEqual(first.diff);
  expect(await finish()).toMatchObject({ coverage: "partial", totals: { products: 1, attention: 1, maintenance: 0 } });
  await db.run(discardDiscoveryProposals(a, { runId, requestId: "discard", proposalIds: [proposalId] }));
  expect((await read()).discarded).toBe(true);
  await expect(db.run(finishDiscovery(a, { runId, action: "cancel", requestId: "cancel" }))).rejects.toMatchObject({ _tag: "Conflict" });
});

it("requires the same working tree, rejects HEAD evidence and retains a gap even for an empty diff", async () => {
  const a = await member("local");
  const head = "b".repeat(40), fingerprint = "c".repeat(64);
  const { runId } = await db.run(startDiscovery(a, { ...start, comparison: "diff", base: head,
    target: { kind: "working_tree", head, fingerprint } }));
  await db.run(submitChanges(a, { runId, batchId: "empty", batchNo: 0, items: [], seal: seal([], 0) }));
  const result = await db.run(resolveDiscovery(a, { runId, requestId: "add", decisions: [
    { workflowKey: "access", documentKey: draft.slug, outcome: "missing", reason: "Uncovered rule", origin: "existing", paths: ["a.ts"] },
  ] }));
  const taskId = result.taskIds![0]!;
  const save = { runId, requestId: "draft", taskIds: [taskId], documentKey: draft.slug, parent: null, title: draft.title,
    baseRevision: 0, kind: draft.kind, reasons: [{ blockIndex: 0, taskId }] };
  await expect(db.run(saveDiscoveryProposal(a, { ...save, blocks: [{ ...draft.blocks[0]!, sources: [source("a.ts", head)] }] })))
    .rejects.toMatchObject({ _tag: "InvalidInput" });
  await db.run(saveDiscoveryProposal(a, { ...save, blocks: [{ ...draft.blocks[0]!, sources: [] }] }));
  const finish = { runId, action: "finish" as const, requestId: "finish", gaps: ["iOS unavailable"] };
  await expect(db.run(finishDiscovery(a, { ...finish, fingerprint: "a".repeat(64) }))).rejects.toMatchObject({ _tag: "Conflict" });
  expect(await db.run(finishDiscovery(a, { ...finish, fingerprint }))).toMatchObject({ coverage: "partial" });
});

it("supersedes a draft on reassessment and refuses a concurrent stale decision", async () => {
  const a = await member("reassess");
  const { runId } = await db.run(startDiscovery(a, { ...start, comparison: "inventory" }));
  await db.run(submitChanges(a, { runId, batchId: "empty", batchNo: 0, items: [], seal: seal([], 0) }));
  const result = await db.run(resolveDiscovery(a, { runId, requestId: "add", decisions: [
    { workflowKey: "access", documentKey: draft.slug, outcome: "missing", reason: "New feature", origin: "new", paths: ["a.ts"] },
  ] }));
  const taskId = result.taskIds![0]!;
  const saved = await db.run(saveDiscoveryProposal(a, { runId, requestId: "draft", taskIds: [taskId], documentKey: draft.slug,
    parent: null, title: draft.title, kind: draft.kind, baseRevision: 0, reasons: [{ blockIndex: 0, taskId }],
    blocks: [{ ...draft.blocks[0]!, sources: [source("a.ts", "a".repeat(40))] }] }));
  const reassess = (requestId: string) => db.run(resolveDiscovery(a, { runId, requestId, decisions: [
    { taskId, expectedVersion: 1, outcome: "unchanged", reason: "Found existing owner", paths: ["a.ts"] },
  ] }));
  const concurrent = await Promise.allSettled([reassess("one"), reassess("two")]);
  expect(concurrent.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect((await db.run(getDiscoveryProposal(a, { runId, proposalId: saved.proposalId! }))).discarded).toBe(true);
  expect(await db.run(finishDiscovery(a, { runId, requestId: "done", action: "finish", inventoryComplete: true })))
    .toMatchObject({ totals: { products: 0 } });
});

it("reports pre-existing omissions separately, flags unknown origin and keeps mixed documents together", async () => {
  const a = await member("origins");
  const { runId } = await db.run(startDiscovery(a, { ...start, comparison: "inventory" }));
  await db.run(submitChanges(a, { runId, items: [], batchId: "empty", batchNo: 0, seal: seal([], 0) }));
  for (const [documentKey, origins] of [["bridge", ["existing"]], ["mixed", ["existing", "new"]], ["unclear", ["unknown"]]] as const) {
    const { taskIds } = await db.run(resolveDiscovery(a, { runId, requestId: documentKey, decisions: origins.map(origin => ({
      workflowKey: documentKey + origin, documentKey, origin, outcome: "missing", reason: "Missing rule", paths: ["a.ts"],
    })) }));
    await db.run(saveDiscoveryProposal(a, { runId, requestId: documentKey, documentKey, baseRevision: 0, title: documentKey,
      parent: null, kind: "feature", blocks: origins.map(title => ({ ...draft.blocks[0]!, title, sources: [source("a.ts", "a".repeat(40))] })),
      taskIds: taskIds!, reasons: taskIds!.map((taskId, blockIndex) => ({ taskId, blockIndex })) }));
  }
  const done = await db.run(finishDiscovery(a, { runId, requestId: "done", action: "finish", inventoryComplete: true }));
  expect(done).toMatchObject({ coverage: "partial", totals: { products: 1, knowledgeGaps: 1, attention: 1, maintenance: 0 } });
  expect(await db.run(getDiscoveryState(a, { runId, section: "report" }))).toMatchObject({
    totals: done.totals, total: 3, items: [
      { documentKey: "mixed", group: "product", origins: ["existing", "new"] },
      { documentKey: "bridge", group: "knowledge_gap" },
      { documentKey: "unclear", group: "attention", origins: ["unknown"] },
    ],
  });
});
