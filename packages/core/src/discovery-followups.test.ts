import { expect, it } from "vitest";
import type { Actor, DiscoveryDecision } from "@specline/contract";
import { pendingFollowups } from "./discovery-followups.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";
import { contentHash } from "./snapshots.ts";
import { getDiscoveryState, startDiscovery, submitChanges, resolveDiscovery, finishDiscovery } from "./discovery.ts";
import { configureDiscovery, reviewDiscovery, applyDiscovery } from "./discovery-apply.ts";

const db = await testDatabase();
const sha = (repo: string) => (repo === "api" ? "a" : "b").repeat(40);
const branch = "integration";
const referral = {
  workflowKey: "access", paths: ["access.ts"], reason: "Server role changed, mobile client unavailable.",
  question: { key: "role", text: "Does the client display this action?", targetRepo: "mobile" },
  outcome: "uncertain",
} as const;
async function setup(name: string) {
  const workspace = await db.run(testWorkspace(name));
  const person = await db.run(testMember(workspace.id, { name, email: name + "@demo.test", role: "admin" }));
  const actor = { ...person, viaAgent: true };
  for (const repo of ["api", "mobile", "web"])
    await db.run(configureDiscovery(actor, { repo, branch, expectedGeneration: 0 }));
  return actor;
}

async function prepare(actor: Actor, repo: string, requestId: string, decision?: DiscoveryDecision) {
  const start = { requestId, repo, branch, target: { kind: "commit", sha: sha(repo) }, purpose: "publish",
    scope: { kind: "repository" }, comparison: "diff", base: "c".repeat(40) } as const;
  const { runId } = await db.run(startDiscovery(actor, start));
  await db.run(submitChanges(actor, { runId, items: [], batchNo: 0, batchId: "empty", seal: { count: 0, batches: 0, hash: contentHash([]) } }));
  const result = decision && await db.run(resolveDiscovery(actor, { runId, requestId: "resolve", decisions: [decision] }));
  await db.run(finishDiscovery(actor, { runId, requestId: "finish", action: "finish", inventoryComplete: true }));
  return { runId, proposalIds: [], followupTaskIds: result?.taskIds ?? [], sha: sha(repo) };
}

async function apply(actor: Actor, selection: Awaited<ReturnType<typeof prepare>>) {
  const { reviewHash } = await db.run(reviewDiscovery(actor, selection));
  const input = { ...selection, reviewHash, requestId: "apply" };
  const result = await db.run(applyDiscovery(actor, input));
  expect(await db.run(applyDiscovery(actor, input))).toEqual(result);
  return result.followups!;
}

function close(closesFollowupId: string): DiscoveryDecision {
  return { workflowKey: "access", outcome: "unchanged", reason: "The client already hides it.",
    paths: ["access.ts"], closesFollowupId };
}

it("keeps a referral visible in the target repository even after an empty diff", async () => {
  const actor = await setup("follow");
  const source = await prepare(actor, "api", "source", referral);
  const target = await prepare(actor, "mobile", "target");
  expect(await db.run(pendingFollowups(actor, "mobile"))).toEqual([]);
  const { opened } = await apply(actor, source);
  expect(opened).toHaveLength(1);
  const expected = { id: opened[0], sourceRunId: source.runId, sourceRepo: "api", sourceSha: sha("api"),
    question: referral.question, paths: referral.paths };
  expect(await db.run(getDiscoveryState(actor, { runId: target.runId }))).toMatchObject({ followups: [expected] });
  expect(await db.run(getDiscoveryState(actor, { repo: "mobile" }))).toMatchObject({ followups: [expected] });
  expect(await db.run(pendingFollowups(actor, "web"))).toEqual([]);
  const answer = await prepare(actor, "mobile", "answer", close(opened[0]!));
  expect((await apply(actor, answer)).closed).toEqual(opened);
  expect(await db.run(pendingFollowups(actor, "mobile"))).toEqual([]);
});

it("keeps questions isolated and accepts just one competing answer in the target repository", async () => {
  const a = await setup("client"), b = await setup("other");
  const source = await prepare(a, "api", "origin", referral);
  const { opened } = await apply(a, source);
  const answer = close(opened[0]!);
  expect(await db.run(pendingFollowups(b, "mobile"))).toEqual([]);
  for (const [actor, repo] of [[a, "web"], [b, "mobile"]] as const) {
    await expect(apply(actor, await prepare(actor, repo, "wrong", answer))).rejects.toMatchObject({ _tag: "Conflict" });
  }
  expect(await db.run(pendingFollowups(a, "mobile"))).toHaveLength(1);
  const first = await prepare(a, "mobile", "one", answer);
  const second = await prepare(a, "mobile", "two", answer);
  const results = await Promise.allSettled([apply(a, first), apply(a, second)]);
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect(results.find(r => r.status === "rejected")?.reason).toMatchObject({ _tag: "Conflict" });
});

it("requires local evidence at both ends and keeps an inconclusive answer open", async () => {
  const actor = await setup("evidence");
  const noEvidence = await prepare(actor, "api", "no-evidence", { ...referral, paths: [] });
  await expect(apply(actor, noEvidence)).rejects.toMatchObject({ _tag: "InvalidInput" });
  expect(await db.run(pendingFollowups(actor, "mobile"))).toEqual([]);
  const source = await prepare(actor, "api", "origin", referral);
  const { opened } = await apply(actor, source);
  const unconfirmed = await prepare(actor, "mobile", "unknown", {
    ...close(opened[0]!), outcome: "uncertain", question: { key: "role", text: "Which version is supported?" },
  });
  await expect(apply(actor, unconfirmed)).rejects.toMatchObject({ _tag: "InvalidInput" });
  expect(await db.run(pendingFollowups(actor, "mobile"))).toMatchObject([{ id: opened[0] }]);
});
