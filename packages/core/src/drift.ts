import { type Actor, type DiscoveryDecision, type DriftWarning, InvalidInput, type KnowledgeContent, NotAllowed, NotFound,
  type SaveDiscoveryProposal } from "@specline/contract";
import { type SQL, and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { query, schema, transaction } from "./db/index.ts";
import { type Check, currentSource } from "./discovery-checks.ts";
import { contentHash, lockEntry, scope } from "./snapshots.ts";

const { entries, verificationHistory: history, discoveryTasks: tasks, discoveryProposals: proposals } = schema;
const open = inArray(history.status, ["changed", "possible_regression"]);
export type { DriftWarning } from "@specline/contract";
// Read only open reviews. The linked immutable task and snapshots retain evidence.
export const driftWarnings = (actor: Actor, slugs: readonly string[]) => Effect.gen(function* () {
  const result = new Map<string, DriftWarning[]>();
  if (!slugs.length) return result;
  const rows = yield* query(db => db.select({
    slug: entries.slug, id: history.id, blockId: history.blockId,
    status: sql<DriftWarning["status"]>`${history.status}`,
    verifiedRevision: history.verifiedRevision, changedRevision: history.changedRevision,
    runId: tasks.runId, proposalId: history.proposalId,
    reason: sql<string>`${tasks.finding}->'decision'->>'reason'`,
  }).from(history).innerJoin(entries, eq(entries.id, history.entryId))
    .innerJoin(tasks, eq(tasks.id, history.taskId))
    .where(and(scope(actor.workspaceId, "knowledge"), inArray(entries.slug, [...slugs]), open))
    .orderBy(asc(history.changedRevision), asc(history.blockId)));
  for (const { slug, ...warning } of rows) {
    const list = result.get(slug) ?? [];
    list.push(warning);
    result.set(slug, list);
  }
  return result;
});

// Called only from the locked human verification transaction, never by Discovery.
export const confirmDrift = (actor: Actor, entryId: string, blockId: string, revision: number) =>
  Effect.gen(function* () {
    if (actor.viaAgent) return yield* new NotAllowed({ reason: "Only people confirm changed behavior." });
    yield* query(db => db.update(history).set({ status: "confirmed", reviewerId: actor.memberId, reviewedAt: new Date() })
      .where(and(eq(history.entryId, entryId), eq(history.blockId, blockId), lte(history.changedRevision, revision), open)));
  });

export const flagRegression = (actor: Actor, slug: string, revision: number, warningId: string) =>
  transaction(Effect.gen(function* () {
    if (actor.viaAgent) return yield* new NotAllowed({ reason: "Only people flag possible regressions." });
    const entry = yield* lockEntry(actor.workspaceId, "knowledge", slug, revision);
    const [row] = yield* query(db => db.select().from(history)
      .where(and(eq(history.id, warningId), eq(history.entryId, entry.id), open)));
    if (!row) return yield* new NotFound({ what: "drift", id: warningId });
    if (row.status === "changed") {
      yield* query(db => db.update(history).set({ status: "possible_regression", reviewerId: actor.memberId,
        reviewedAt: new Date() }).where(eq(history.id, warningId)));
    }
    return { blockId: row.blockId };
  }));

type Verification = { entry_id: string; block_id: string; member_id: string; revision: number; hash: string; created_at: string };
type Applied = {
  runId: string; proposalId: string; entryId: string; verified: readonly unknown[];
  prior: KnowledgeContent; content: KnowledgeContent; revision: number;
};

// Apply has compared the pinned verifications to the locked live entry. Keep the
// original timestamp at PostgreSQL precision. A failure rolls back the write too.
export const recordDiscoveryDrift = (actor: Actor, applied: Applied) => Effect.gen(function* () {
  const { entryId, runId, proposalId, revision, prior, content } = applied;
  if (!applied.verified.length) return;
  const [proposal] = yield* query(db => db.select({ proposed: proposals.proposed }).from(proposals)
    .innerJoin(entries, eq(entries.id, proposals.entryId))
    .where(and(scope(actor.workspaceId, "knowledge"), eq(proposals.id, proposalId), eq(proposals.runId, runId),
      eq(proposals.entryId, entryId), eq(entries.latest, revision))));
  if (!proposal) return yield* new InvalidInput({ reason: "Cannot bind the verification history to this proposal." });
  const { reasons, taskIds } = proposal.proposed as SaveDiscoveryProposal;
  const evidence = yield* query(db => db.select().from(tasks)
    .where(and(eq(tasks.runId, runId), inArray(tasks.id, [...taskIds]))));
  const records: (Omit<typeof history.$inferInsert, "verifiedAt"> & { verifiedAt: SQL })[] = [];
  for (const item of applied.verified as Verification[]) {
    const before = prior.blocks.find(b => b.id === item.block_id);
    const index = content.blocks.findIndex(b => b.id === item.block_id);
    const after = content.blocks[index];
    if (item.entry_id !== entryId || !before || contentHash(before) !== item.hash || !after)
      return yield* new InvalidInput({ reason: "The previous verification cannot be reconciled." });
    if (item.hash === contentHash(after)) continue;
    const taskId = reasons.find(r => r.blockIndex === index)?.taskId;
    const task = evidence.find(t => t.id === taskId);
    if (!task) return yield* new InvalidInput({ reason: "Missing evidence for a verified block." });
    const { decision } = task.finding as { decision: DiscoveryDecision };
    const behavior = (decision.behaviorChanged ?? ["update", "lifecycle"].includes(decision.outcome))
      && before.content !== after.content;
    records.push({
      entryId, blockId: item.block_id, verifierId: item.member_id, verifiedAt: sql`${item.created_at}::timestamptz`,
      verifiedRevision: item.revision, verifiedHash: item.hash, changedRevision: revision, proposalId,
      taskId: task.id, status: behavior ? "changed" : "archived",
    });
  }
  if (records.length) yield* query(db => db.insert(history).values(records).onConflictDoNothing({
    target: [history.entryId, history.blockId, history.changedRevision],
  }));
});

// A block can use several repos or files. Only a source named in an applied
// assessment gets an updated path and date. The pinned source remains visible.
export function checkedSources(entryId: string, blocks: KnowledgeContent["blocks"], checks: Map<string, Check[]>) {
  return blocks.flatMap(block => {
    const list = checks.get(entryId + ":" + block.id);
    if (!list) return [];
    const hash = contentHash(block);
    return block.sources.flatMap((source, sourceIndex) => {
      const current = currentSource(source, hash, list);
      const last = list.findLast(c => c.blockHash === hash && c.repository === current.repository &&
        c.sha === current.commit && c.paths.includes(current.path));
      return last ? [{ ...current, sourceIndex, blockId: block.id, originalPath: source.path, checkedAt: last.at }] : [];
    });
  });
}
