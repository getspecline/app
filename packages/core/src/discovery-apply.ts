import { applyFollowups, pendingFollowups } from "./discovery-followups.ts";
import { loadDiscoveryChecks } from "./discovery-checks.ts";
import { type Actor, type ApplyDiscovery, type ConfigureDiscovery, type ReviewDiscovery, Conflict, InvalidInput, NotAllowed } from "@specline/contract";
import { and, eq, inArray } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { query, schema, transaction } from "./db/index.ts";
import { discoveryStore as store, type Baseline, type Candidate, type Completion, type Config, type Run } from "./discovery.ts";
import { recordDiscoveryDrift } from "./drift.ts";
import { writeKnowledge, moveKnowledge } from "./knowledge.ts";
import { contentHash, scope } from "./snapshots.ts";

const { discoveryRepositories: repos, discoveryProposals: proposals, discoveryChecks: checks, entries, workspaces } = schema;
const conflict = (reason: string) => new Conflict({ reason });
const invalid = (reason: string) => new InvalidInput({ reason });
const lockTree = (actor: Actor) => query(db => db.select({ id: workspaces.id }).from(workspaces)
  .where(eq(workspaces.id, actor.workspaceId)).for("update"));

export const configureDiscovery = (actor: Actor, input: ConfigureDiscovery) => transaction(Effect.gen(function* () {
  if (actor.role !== "admin") return yield* new NotAllowed({ reason: "Only an admin can configure publication." });
  yield* lockTree(actor);
  yield* query(db => db.insert(repos).values({ workspaceId: actor.workspaceId, identity: input.repo }).onConflictDoNothing());
  const [repo] = yield* query(db => db.select().from(repos)
    .where(and(eq(repos.workspaceId, actor.workspaceId), eq(repos.identity, input.repo))).for("update"));
  if (repo!.integrationBranch === input.branch) return { branch: input.branch, generation: repo!.generation };
  if (repo!.generation !== input.expectedGeneration) return yield* conflict("Configuration changed. Read policies again.");
  const generation = repo!.generation + 1;
  yield* query(db => db.update(repos).set({ generation, integrationBranch: input.branch, checkpoint: null }).where(eq(repos.id, repo!.id)));
  return { branch: input.branch, generation };
}));

// Review and apply calculate the same plan. Apply holds locks until all selected
// revisions, checks and the idempotency receipt have committed together.
const plan = (actor: Actor, run: Run, input: ReviewDiscovery, lock: boolean) => Effect.gen(function* () {
  const config = run.config as Config;
  if (run.status !== "completed" || config.purpose !== "publish" || config.target.kind !== "commit" || config.target.sha !== input.sha)
    return yield* conflict("Use a completed publication run at the current integration commit.");
  if (lock) yield* lockTree(actor);
  const [repo] = yield* query(async db => {
    const q = db.select().from(repos).where(and(eq(repos.id, run.repositoryId), eq(repos.workspaceId, actor.workspaceId)));
    return lock ? q.for("update") : q;
  });
  if (!repo || repo.generation !== config.generation || repo.integrationBranch !== config.branch)
    return yield* conflict("Configuration or checkpoint changed. Start another run.");
  const all = yield* store.drafts(run);
  const selected = all.filter(p => input.proposalIds.includes(p.id) && !p.discarded && !p.appliedRevision);
  if (selected.length !== input.proposalIds.length) return yield* conflict("Duplicate, foreign, discarded or already applied proposal.");
  const { completion } = run.manifest as { completion: Completion };
  const rows = yield* store.allTasks(run);
  const decisions = new Map(rows.map(t => [t.id, store.decision(t)!]));
  const baseline = run.baseline as Baseline;
  const bySlug = new Map(baseline.entries.map(e => [e.slug, e]));
  const byId = new Map(baseline.entries.map(e => [e.id, e]));
  const external = new Map<string, string>();
  const maintenance = rows.filter(t => {
    const d = store.decision(t)!;
    return (t.finding as Candidate).block && !d.question && ["unchanged", "evidence_only"].includes(d.outcome);
  });
  const tasks = input.includeMaintenance ? maintenance : [];
  for (const task of tasks) {
    const { gap, reasons, decision } = task.finding as Candidate;
    if (gap || !reasons.length || reasons.some(r => r.status === "unavailable" || r.status === "deleted" || !decision!.paths.includes(r.path)))
      return yield* conflict("Cannot record a check without evidence for each changed source: " + task.id);
  }
  const handoffs = rows.filter(t => input.followupTaskIds?.includes(t.id));
  if (handoffs.length !== (input.followupTaskIds?.length ?? 0)) return yield* invalid("Unknown or duplicate follow-up task.");
  for (const t of handoffs) {
    const d = decisions.get(t.id)!;
    if (!d.question?.targetRepo && !d.closesFollowupId) return yield* invalid("Expected a cross-repository task.");
    if (["missing", "update", "lifecycle"].includes(d.outcome) && !selected.some(p => store.data(p).taskIds.includes(t.id)))
      return yield* conflict("Include the associated proposal.");
  }
  const outstanding = yield* pendingFollowups(actor, config.repo);
  const uncovered = outstanding.some(link => !handoffs.some(t => decisions.get(t.id)!.closesFollowupId === link.id));
  const full = !uncovered && config.scope.kind === "repository" && completion.coverage === "full" &&
    (config.comparison !== "diff" || (!!repo.checkpoint && config.base === repo.checkpoint)) &&
    completion.proposalIds.length === selected.length &&
    tasks.length === maintenance.length;
  if (!selected.length && !tasks.length && !handoffs.length && !full) return yield* invalid("Select at least one proposal or a maintenance check.");
  const touched = new Set(tasks.map(t => (t.finding as Candidate).block!.slug));
  for (const task of handoffs) {
    const slug = decisions.get(task.id)!.documentKey;
    if (slug) touched.add(slug);
  }
  for (const p of selected) {
    const draft = store.data(p);
    touched.add(p.documentKey);
    if (draft.parent && bySlug.has(draft.parent)) touched.add(draft.parent);
    for (const edge of draft.relationships ?? []) {
      const owner = byId.get(edge.targetEntryId);
      if (owner) touched.add(owner.slug);
      else {
        const pin = baseline.externalTargets?.[edge.targetEntryId];
        if (!pin) return yield* invalid("Missing relationship target at run start. Repeat discovery.");
        external.set(pin.slug, pin.hash);
      }
    }
    for (const id of draft.taskIds) {
      const d = decisions.get(id);
      if (!d || d.question || d.origin === "unknown") return yield* conflict("Unresolved evidence in " + p.documentKey);
    }
    if (!draft.changed.length && draft.relationships) {
      // A graph-only update must still point to an assessed source.
      for (const taskId of draft.taskIds) {
        const d = decisions.get(taskId)!;
        const support = draft.blocks.find(block => block.id === d.blockId);
        if (!support?.sources.some(s => s.repository === config.repo && d.paths.includes(s.path)))
          return yield* conflict("Relationship change lacks an assessed source.");
      }
    }
    if (draft.lifecycle && !draft.reasons.some(r => decisions.get(r.taskId)?.lifecycle === draft.lifecycle))
      return yield* conflict("A lifecycle transition needs a changed block with direct evidence of the transition.");
    for (const reason of draft.reasons) {
      const block = draft.blocks[reason.blockIndex]!;
      const paths = decisions.get(reason.taskId)!.paths;
      if (block.evidence !== "direct" || !block.sources.some(s => s.repository === config.repo && s.commit === input.sha && paths.includes(s.path)))
        return yield* conflict("Require direct evidence on the integration commit for " + block.title);
    }
  }
  if (lock) yield* query(db => db.select({ id: entries.id }).from(entries).where(and(scope(actor.workspaceId, "knowledge"),
    full ? undefined : inArray(entries.slug, [...touched, ...external.keys()]))).orderBy(entries.id).for("update"));
  const latest = yield* store.current(actor);
  const live = new Map(latest.map(e => [e.slug, e]));
  for (const [slug, hash] of external) {
    const target = live.get(slug);
    if (!target || contentHash(target) !== hash) return yield* conflict("Relationship target changed since discovery: " + slug);
  }
  for (const slug of touched) {
    if (contentHash([bySlug.get(slug)]) !== contentHash([live.get(slug)]))
      return yield* conflict("Knowledge changed since discovery: " + slug);
  }
  const ids = baseline.entries.filter(e => full || touched.has(e.slug)).map(e => e.id);
  const checksNow = yield* loadDiscoveryChecks(actor.workspaceId, ids);
  for (const [key, list] of checksNow) {
    if (contentHash(list) !== baseline.checkHashes?.[key]) return yield* conflict("Source checks changed. Repeat discovery.");
  }
  const advance = !!full && contentHash(latest) === contentHash(baseline.entries) && repo.checkpoint !== input.sha;
  const ordered: typeof selected = [];
  const pending = new Map(selected.map(p => [p.documentKey, p]));
  while (pending.size) {
    const next = [...pending.values()].find(p => {
      const parent = store.data(p).parent;
      return !parent || (!pending.has(parent) && (live.has(parent) || ordered.some(v => v.documentKey === parent)));
    });
    if (!next) return yield* conflict("Include required parent proposals in this selection.");
    ordered.push(next);
    pending.delete(next.documentKey);
  }
  const documents = ordered.map(p => {
    const draft = store.data(p);
    const verified = bySlug.get(p.documentKey)?.verified as { block_id: string }[] | undefined;
    return { proposalId: p.id, documentKey: p.documentKey, baseRevision: p.baseRevision ?? 0,
      changed: draft.changed, previouslyVerified: verified?.filter(v => draft.changed.includes(v.block_id)).map(v => v.block_id) ?? [],
      origins: [...new Set(draft.taskIds.map(id => decisions.get(id)!.origin ?? "new"))].sort(),
      lifecycle: draft.lifecycle, parent: draft.parent, replacesRelationships: draft.relationships !== undefined };
  });
  const reviewHash = contentHash([run.id, config, ordered.map(p => [p.id, p.proposed]), !!input.includeMaintenance,
    tasks.map(t => t.id), handoffs.map(t => t.id), advance]);
  return { reviewHash, documents, ordered, tasks, handoffs, advance, repo, bySlug };
});

export const reviewDiscovery = (actor: Actor, input: ReviewDiscovery) => Effect.gen(function* () {
  const run = yield* store.lookup(actor, input.runId);
  const { reviewHash, documents, tasks, handoffs, advance } = yield* plan(actor, run, input, false);
  return { runId: run.id, reviewHash, documents, maintenance: tasks.length, followupTaskIds: handoffs.map(t => t.id), advancesCheckpoint: advance };
});

export const applyDiscovery = (actor: Actor, input: ApplyDiscovery) =>
  store.mutate(actor, input.runId, "apply:" + input.requestId, input, run => Effect.gen(function* () {
    const { reviewHash, ordered, tasks, handoffs, advance, repo, bySlug } = yield* plan(actor, run, input, true);
    if (reviewHash !== input.reviewHash) return yield* conflict("Selection changed. Review it again.");
    const published = [];
    for (const row of ordered) {
      const d = store.data(row);
      const entry = bySlug.get(row.documentKey);
      const prior = entry ? yield* store.pinnedContent(entry) : undefined;
      if (entry && entry.parent !== d.parent) yield* moveKnowledge(actor, entry.slug, d.parent, entry.parent);
      const saved = yield* writeKnowledge(actor, { slug: row.documentKey, expectedRevision: d.baseRevision, parentSlug: d.parent,
        title: d.title, kind: d.kind, blocks: d.blocks, relationships: d.relationships }, { discovery: true, lifecycle: d.lifecycle });
      if (entry && prior) yield* recordDiscoveryDrift(actor, { runId: run.id, proposalId: row.id, entryId: entry.id,
        verified: entry.verified, prior, content: saved.content, revision: saved.revision });
      yield* query(db => db.update(proposals).set({ appliedRevision: saved.revision, appliedAt: new Date() }).where(eq(proposals.id, row.id)));
      published.push({ slug: saved.slug, revision: saved.revision });
    }
    let checked = 0;
    for (const t of tasks) {
      const { block, reasons, decision } = t.finding as Candidate;
      const moved = reasons.find(r => r.status === "renamed" && decision!.paths.includes(r.path));
      const inserted = yield* query(db => db.insert(checks).values({ taskId: t.id, repositoryId: repo.id, entryId: block!.entryId,
        blockId: block!.blockId, blockHash: block!.hash, sha: input.sha, oldPath: moved?.oldPath, path: moved?.path })
        .onConflictDoNothing().returning({ id: checks.taskId }));
      checked += inserted.length;
    }
    const followups = yield* applyFollowups(actor, run.id, repo.identity, input.sha, handoffs);
    if (advance) yield* query(db => db.update(repos).set({ checkpoint: input.sha, generation: repo.generation + 1 }).where(eq(repos.id, repo.id)));
    return { runId: run.id, status: run.status, published, checked, followups, checkpoint: advance ? input.sha : repo.checkpoint };
  }));
