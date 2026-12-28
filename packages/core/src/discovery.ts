import { pendingFollowups } from "./discovery-followups.ts";
import { relationshipWarnings, snapshotRelationships } from "./knowledge-graph.ts";
import { currentSource, loadDiscoveryChecks } from "./discovery-checks.ts";
import { type DiscoveryDecision, type ResolveDiscovery, type SaveDiscoveryProposal, type GetDiscoveryProposal, type DiscardDiscoveryProposals, type Actor, DiscoveryPath, DiscoveryRepository, Conflict, InvalidInput, NotAllowed, NotFound, type KnowledgeContent,
  type DiscoveryChange, type DiscoveryState, type FinishDiscovery, type StartDiscovery, type SubmitChanges } from "@specline/contract";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import * as Schema from "effect/Schema";
import * as Effect from "effect/Effect";
import { type Db, query, schema, transaction } from "./db/index.ts";
import { contentHash, scope } from "./snapshots.ts";

const { discoveryRepositories: repos, discoveryRuns: runs, discoveryChanges: changes,
  discoveryTasks: tasks, discoveryProposals: proposals, entries, snapshots, verifications } = schema;
const invalid = (reason: string) => new InvalidInput({ reason });
const conflict = (reason: string) => new Conflict({ reason });
const absent = (id: string) => new NotFound({ what: "discovery", id });
type Run = typeof runs.$inferSelect;
type Config = { purpose?: "preview" | "publish"; generation?: number; checkpoint?: string | null } & Required<Pick<StartDiscovery, "branch" | "comparison" | "scope" | "repo" | "target">> & Pick<StartDiscovery, "base">;
type BlockRef = { entryId: string; slug: string; revision: number; blockId: string; heading: string; hash: string };
type Group = { groupId: string; path: string; sha: string; refs: BlockRef[] };
type TargetPin = { slug: string; revision: number; hash: string };
type Baseline = { externalTargets?: Record<string, TargetPin>; checkHashes?: Record<string, string>; entries: Entry[]; groups: Group[]; gaps: BlockRef[] };
type Receipts = Record<string, { hash: string; result: Result }>;
type Result = { followups?: { opened: string[]; closed: string[] }; published?: { slug: string; revision: number }[]; checkpoint?: string | null; checked?: number; openTasks?: number; taskIds?: string[]; proposalId?: string; changed?: string[]; totals?: Record<string, number>; coverage?: string; sources?: ReturnType<typeof firstSources>; runId: string; status: string; taskCount?: number; accepted?: number; missing?: number[] };

const cursorPrefix = (workspaceId: string, input: DiscoveryState) =>
  contentHash([workspaceId, input.runId, input.section ?? "summary", input.repo, input.branch, input.status, input.taskId, input.entryId]) + ":";
const sourceSummary = ({ groupId, path, sha, refs }: Group) => ({ groupId, path, sha, blocks: refs.length });
const firstSources = (workspaceId: string, runId: string, baseline: Baseline) => ({
  items: baseline.groups.slice(0, 100).map(sourceSummary),
  total: baseline.groups.length,
  nextCursor: baseline.groups.length > 100 ? cursorPrefix(workspaceId, { runId, section: "sources" }) + "100" : null,
});
function started(workspaceId: string, runId: string, baseline: Baseline, comparison: Config["comparison"]): Result {
  return { runId, status: "collecting", ...(comparison === "citations" ? { sources: firstSources(workspaceId, runId, baseline) } : {}) };
}

const current = (actor: Actor) => query(db => db.select({
  id: entries.id, slug: entries.slug, revision: entries.latest, parent: entries.parentSlug, related: entries.relatedSlugs,
  verified: sql<unknown[]>`coalesce((select jsonb_agg(to_jsonb(v) order by v.block_id)
    from ${verifications} v where v.entry_id = ${entries.id}), '[]'::jsonb)`,
}).from(entries).where(scope(actor.workspaceId, "knowledge")).orderBy(entries.number));
type Entry = Effect.Success<ReturnType<typeof current>>[number];

function subtree(rows: Entry[], selection: Config["scope"]) {
  if (selection.kind === "repository") return rows;
  const parents = new Map(rows.map(r => [r.slug, r.parent]));
  return rows.filter(r => {
    const seen = new Set<string>();
    let slug: string | null = r.slug;
    while (slug && !seen.has(slug)) {
      if (slug === selection.slug) return true;
      seen.add(slug);
      slug = parents.get(slug) ?? null;
    }
    return false;
  });
}

// Read immutable revisions pinned by the first statement, even if latest advances while collecting.
const pin = (actor: Actor, config: Config) => Effect.gen(function* () {
  const workspace = yield* current(actor);
  const selected = subtree(workspace, config.scope);
  if (!selected.length && config.scope.kind === "module") return yield* invalid("Unknown Knowledge subtree.");
  const pinned = sql`jsonb_to_recordset(${JSON.stringify(selected.map(({ id, revision }) => ({ id, revision })))}::jsonb)
    as p(id uuid, revision integer)`;
  const blocks = yield* query(db => db.execute<{ id: string; block: KnowledgeContent["blocks"][number] }>(sql`
    select p.id, b as block from ${pinned} join snapshots s on s.entry_id=p.id and s.revision=p.revision
    cross join lateral jsonb_array_elements(s.content->'blocks') b`));
  const owners = new Map(selected.map(e => [e.id, e]));
  const refs = new Map<string, BlockRef>();
  const gaps: BlockRef[] = [];
  for (const { id, block } of blocks.rows) {
    const owner = owners.get(id)!;
    const ref = { entryId: id, slug: owner.slug, revision: owner.revision, blockId: block.id,
      heading: block.title, hash: contentHash(block) };
    refs.set(id + ":" + block.id, ref);
    if (!block.sources.length) gaps.push(ref);
  }
  const sources = yield* query(db => db.execute<{ id: string; block_id: string; path: string; sha: string }>(sql`
    select distinct p.id, k.block_id, k.path, k.sha from ${pinned}
    join knowledge_sources k on k.entry_id=p.id and k.revision=p.revision
    where k.workspace_id=${actor.workspaceId} and k.repository=${config.repo}
    order by k.sha,k.path,p.id,k.block_id`));
  const checks = yield* loadDiscoveryChecks(actor.workspaceId, selected.map(e => e.id));
  const groups = new Map<string, Group>();
  for (const source of sources.rows) {
    const { id, block_id } = source;
    const key = id + ":" + block_id;
    const ref = refs.get(key)!;
    const { path, commit: sha } = currentSource({ repository: config.repo, path: source.path, commit: source.sha },
      ref.hash, checks.get(key) ?? []);
    if (!Schema.is(DiscoveryPath)(path) || !/^[a-f0-9]{7,64}$/i.test(sha)) {
      gaps.push(refs.get(id + ":" + block_id)!);
      continue;
    }
    const groupId = contentHash([config.repo, path, sha]);
    const g = groups.get(groupId) ?? { groupId, path, sha, refs: [] as BlockRef[] };
    if (!g.refs.includes(ref)) g.refs.push(ref);
    groups.set(groupId, g);
  }
  const checkHashes = Object.fromEntries([...checks].map(([key, list]) => [key, contentHash(list)]));
  // Cross-module references need stable inputs without adding outside entries
  // to the editable subtree, task candidates, source batches or inventory.
  const externalTargets = config.scope.kind === "module"
    ? Object.fromEntries(workspace.filter(e => !owners.has(e.id)).map(e =>
      [e.id, { slug: e.slug, revision: e.revision, hash: contentHash(e) }]))
    : undefined;
  return { externalTargets, checkHashes, entries: selected, groups: [...groups.values()], gaps: [...new Set(gaps)] };
});

const lookup = (actor: Actor, id: string, lock = false) => Effect.gen(function* () {
  const [row] = yield* query(async db => {
    const q = db.select({ run: runs }).from(runs).innerJoin(repos, eq(repos.id, runs.repositoryId))
      .where(and(eq(repos.workspaceId, actor.workspaceId), eq(runs.id, id)));
    return lock ? q.for("update", { of: runs }) : q;
  });
  if (!row) return yield* absent(id);
  return row.run;
});

function mutate<E>(actor: Actor, id: string, key: string, input: unknown,
  execute: (run: Run) => Effect.Effect<Result, E, Db>) {
  return transaction(Effect.gen(function* () {
    const run = yield* lookup(actor, id, true);
    if (run.authorId !== actor.memberId) return yield* new NotAllowed({ reason: "Only the author can change this preview." });
    const receipts = run.receipts as Receipts;
    const hash = contentHash(input);
    const previous = receipts[key];
    if (previous) {
      if (previous.hash !== hash) return yield* conflict("Request key reused with different input.");
      return previous.result;
    }
    const result = yield* execute(run);
    yield* query(db => db.update(runs).set({
      updatedAt: new Date(), status: result.status, pausedFrom: result.status === "paused" ? run.status : null,
      receipts: { ...receipts, [key]: { hash, result } },
    }).where(eq(runs.id, id)));
    return result;
  }));
}

export const startDiscovery = (actor: Actor, input: StartDiscovery): Effect.Effect<Result, Conflict | InvalidInput | NotAllowed | NotFound, Db> => {
  if (input.resumeRunId) return mutate(actor, input.resumeRunId, "resume:" + input.requestId, input, run =>
    Effect.gen(function* () {
      if (run.status !== "paused" || !run.pausedFrom) return yield* conflict("Run is not paused.");
      if (contentHash((run.config as Config).target) !== contentHash(input.target)) return yield* conflict("Target changed. Start another preview.");
      return { runId: run.id, status: run.pausedFrom };
    }));
  return transaction(Effect.gen(function* () {
    const { repo, comparison, branch, target, base, requestId } = input;
    if (!repo || !branch || !comparison || !input.scope) return yield* invalid("Supply repo, comparison, branch and scope.");
    if ((comparison === "diff") !== !!base || (target.kind === "working_tree" && base !== target.head))
      return yield* invalid("Diff requires a base. Local changes require HEAD as base.");
    const config: Config = { repo, branch, target, base, comparison, scope: input.scope };
    const requestHash = contentHash(input);
    // Serialize only competing starts for this member and request key.
    yield* query(db => db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${actor.memberId + ":" + requestId}, 0))`));
    const [existing] = yield* query(db => db.select({ id: runs.id, hash: runs.requestHash, baseline: runs.baseline }).from(runs)
      .innerJoin(repos, eq(runs.repositoryId, repos.id)).where(and(eq(repos.workspaceId, actor.workspaceId),
        eq(runs.authorId, actor.memberId), eq(runs.requestId, requestId))));
    if (existing) {
      if (existing.hash !== requestHash) return yield* conflict("Start key already used.");
      return started(actor.workspaceId, existing.id, existing.baseline as Baseline, comparison);
    }

    yield* query(db => db.insert(repos).values({ workspaceId: actor.workspaceId, identity: repo }).onConflictDoNothing());
    const [repository] = yield* query(db => db.select().from(repos)
      .where(and(eq(repos.workspaceId, actor.workspaceId), eq(repos.identity, repo))));
    if (input.purpose === "publish") {
      if (target.kind !== "commit" || repository!.integrationBranch !== branch)
        return yield* conflict("Publication requires a commit on the configured integration branch.");
      config.purpose = "publish";
      config.generation = repository!.generation;
      config.checkpoint = repository!.checkpoint;
    }
    const baseline = yield* pin(actor, config);
    const [created] = yield* query(db => db.insert(runs).values({ repositoryId: repository!.id, authorId: actor.memberId,
      requestId, requestHash, config, baseline }).returning({ runId: runs.id, status: runs.status }));
    return started(actor.workspaceId, created!.runId, baseline, comparison);
  }));
};

export const finishDiscovery = (actor: Actor, input: FinishDiscovery) =>
  mutate(actor, input.runId, "finish:" + input.requestId, input, run => Effect.gen(function* () {
    if (input.action === "finish") return yield* complete(run, input);
    if (run.status === "completed" || run.status === "cancelled" || (run.status === "paused" && input.action === "pause"))
      return yield* conflict("Run is already " + run.status);
    return { runId: run.id, status: input.action === "pause" ? "paused" : "cancelled" };
  }));

type Candidate = { version?: number; block?: BlockRef; reasons: DiscoveryChange[]; gap?: string; decision?: DiscoveryDecision };
function candidates(baseline: Baseline, items: DiscoveryChange[], mode: Config["comparison"]) {
  const found = new Map<string, Candidate>();
  const byPath = new Map<string, BlockRef[]>();
  const byId = new Map(baseline.groups.map(g => [g.groupId, g]));
  for (const group of baseline.groups) {
    const refs = byPath.get(group.path) ?? [];
    refs.push(...group.refs);
    byPath.set(group.path, refs);
  }
  for (const item of items) {
    if (item.status === "same") continue;
    const refs = item.groupId ? byId.get(item.groupId)!.refs :
      [...(byPath.get(item.path) ?? []), ...(item.oldPath ? byPath.get(item.oldPath) ?? [] : [])];
    if (!refs.length) found.set("path:" + item.path, { reasons: [item] });
    for (const block of refs) {
      const key = "block:" + block.entryId + ":" + block.blockId;
      const task: Candidate = found.get(key) ?? { block, reasons: [] };
      if (!task.reasons.includes(item)) task.reasons.push(item);
      found.set(key, task);
    }
  }
  if (mode !== "diff") for (const block of baseline.gaps) {
    found.set("gap:" + block.entryId + ":" + block.blockId, { block, gap: "missing_or_unsafe_source", reasons: [] });
  }
  return found;
}

export const submitChanges = (actor: Actor, input: SubmitChanges) =>
  mutate(actor, input.runId, "batch:" + input.batchId, input, run => Effect.gen(function* () {
    if (run.status !== "collecting") return yield* conflict("Run is not collecting changes.");
    const { items, batchNo, seal } = input;
    const baseline = run.baseline as Baseline;
    const { comparison } = run.config as Config;
    if (!items.length && !seal) return yield* invalid("Empty batch requires a seal.");
    const groups = new Map(baseline.groups.map(g => [g.groupId, g.path]));
    for (const item of items) {
      if ((item.status === "renamed") !== !!item.oldPath || item.oldPath === item.path) return yield* invalid("Invalid rename.");
      if (comparison === "citations") {
        if (!item.groupId || groups.get(item.groupId) !== (item.oldPath ?? item.path) || item.status === "added")
          return yield* invalid("Expected an issued citation and its original path.");
      } else if (item.groupId || item.status === "same") return yield* invalid("Expected a changed path.");
    }
    const batches = yield* query(db => db.select().from(changes).where(eq(changes.runId, run.id)).orderBy(changes.batchNo));
    if (items.length) {
      if (batches.some(b => b.batchNo === batchNo)) return yield* conflict("Batch number is taken.");
      const row = { runId: run.id, batchNo, items };
      yield* query(db => db.insert(changes).values(row));
      batches.push(row);
      batches.sort((a, b) => a.batchNo - b.batchNo);
    }
    const all = batches.flatMap(b => b.items as DiscoveryChange[]);
    if (new Set(all.map(x => x.groupId ?? x.path)).size !== all.length) return yield* invalid("Duplicate change.");
    const progress = { runId: run.id, status: run.status, accepted: batches.length };
    if (!seal) return progress;
    if (batches.some(b => b.batchNo >= seal.batches)) return yield* invalid("Unexpected batch number.");
    const received = new Set(batches.map(b => b.batchNo));
    const missing: number[] = [];
    for (let n = 0; n < seal.batches && missing.length < 100; n++) if (!received.has(n)) missing.push(n);
    if (missing.length) return { ...progress, missing };
    if (all.length !== seal.count || contentHash(all) !== seal.hash) return yield* invalid("Manifest count or digest mismatch.");
    if (comparison === "citations" && all.length !== groups.size) return yield* invalid("Incomplete source coverage.");
    const pending = candidates(baseline, all, comparison);
    const rows = [...pending].map(([taskKey, finding]) => ({ runId: run.id, taskKey, finding }));
    for (let i = 0; i < rows.length; i += 250) yield* query(db => db.insert(tasks).values(rows.slice(i, i + 250)));
    yield* query(db => db.update(runs).set({ manifest: seal }).where(eq(runs.id, run.id)));
    return { ...progress, status: "analyzing", taskCount: rows.length };
  }));

export const getDiscoveryState = (actor: Actor, input: DiscoveryState) => Effect.gen(function* () {
  const { runId, repo, branch, status, cursor, taskId, entryId } = input;
  const section = input.section ?? "summary";
  const prefix = cursorPrefix(actor.workspaceId, input);
  const offset = cursor ? Number(cursor.slice(prefix.length)) : 0;
  if (cursor && (!cursor.startsWith(prefix) || !Number.isSafeInteger(offset) || offset < 0))
    return yield* invalid("Invalid discovery cursor.");
  const page = <T>(list: T[], size = 20) => ({
    items: list.slice(offset, offset + size), total: list.length,
    nextCursor: offset + size < list.length ? prefix + (offset + size) : null,
  });
  if (!runId) {
    if (input.section || taskId || entryId) return yield* invalid("Choose a run.");
    const list = yield* query(db => db.select({ runId: runs.id, config: runs.config, status: runs.status,
      createdAt: runs.createdAt, updatedAt: runs.updatedAt }).from(runs).innerJoin(repos, eq(repos.id, runs.repositoryId))
      .where(and(eq(repos.workspaceId, actor.workspaceId), repo ? eq(repos.identity, repo) : undefined,
        status ? eq(runs.status, status) : undefined, branch ? sql`${runs.config}->>'branch' = ${branch}` : undefined))
      .orderBy(desc(runs.createdAt), asc(runs.id)));
    const identities = yield* query(db => db.execute<{ repository: string }>(sql`
      select distinct k.repository from knowledge_sources k join entries e on e.id=k.entry_id and e.latest=k.revision
      where k.workspace_id=${actor.workspaceId} order by k.repository`));
    const policies = yield* query(db => db.select({ repo: repos.identity, branch: repos.integrationBranch,
      generation: repos.generation, checkpoint: repos.checkpoint }).from(repos).where(eq(repos.workspaceId, actor.workspaceId)));
    return { ...page(list), policies, followups: repo ? yield* pendingFollowups(actor, repo) : [], repositories: identities.rows.map(r => r.repository).filter(Schema.is(DiscoveryRepository)) };
  }
  const run = yield* lookup(actor, runId);
  const baseline = run.baseline as Baseline;
  const config = run.config as Config;
  const meta = { runId, status: run.status, config, manifest: run.manifest, updatedAt: run.updatedAt,
    hasMatchingSources: baseline.groups.length > 0, entries: baseline.entries.length, groups: baseline.groups.length, gaps: baseline.gaps.length };
  if (section === "sources") return { ...meta, ...page(baseline.groups.map(sourceSummary), 100) };
  if (section === "entry") {
    const entry = baseline.entries.find(e => e.id === entryId);
    if (!entry) return yield* absent(entryId ?? "");
    return { ...meta, entry: { ...entry, content: yield* pinnedContent(entry) } };
  }
  if (section === "batches") {
    const list = yield* query(db => db.select({ batchNo: changes.batchNo, count: sql<number>`jsonb_array_length(${changes.items})` })
      .from(changes).where(eq(changes.runId, runId)).orderBy(changes.batchNo));
    return { ...meta, ...page(list, 100) };
  }
  if (section === "tasks") {
    const list = yield* query(db => db.select().from(tasks).where(and(eq(tasks.runId, runId),
      taskId ? eq(tasks.id, taskId) : undefined)).orderBy(tasks.taskKey));
    return { ...meta, ...page(list) };
  }
  const latest = subtree(yield* current(actor), config.scope);
  const followups = yield* pendingFollowups(actor, config.repo);
  if (section === "report") {
    if (run.status !== "completed") return yield* conflict("Finish analysis first.");
    const completion = (run.manifest as { completion: Completion }).completion;
    const all = yield* drafts(run);
    const result = report(yield* allTasks(run), all.filter(p => completion.proposalIds.includes(p.id)));
    return { ...meta, ...completion, followups, knowledgeChangedByPreview: false, applied: all.filter(p => p.appliedRevision).length, totals: result.totals,
      baselineChanged: contentHash(latest) !== contentHash(baseline.entries),
      discardedIds: all.filter(p => p.discarded).map(p => p.id), ...page(result.items) };
  }
  const [counts] = yield* query(db => db.select({ taskCount: sql<number>`count(*)::int` }).from(tasks).where(eq(tasks.runId, runId)));
  const saved = (yield* drafts(run)).map(({ id, documentKey, discarded, appliedRevision }) => ({ proposalId: id, documentKey, discarded, appliedRevision }));
  return { ...meta, ...counts, followups, proposals: saved, baselineChanged: contentHash(latest) !== contentHash(baseline.entries) };
});

const pinnedContent = (entry: Entry) => Effect.gen(function* () {
  const [row] = yield* query(db => db.select({ content: snapshots.content }).from(snapshots)
    .where(and(eq(snapshots.entryId, entry.id), eq(snapshots.revision, entry.revision))));
  if (!row) return yield* absent(entry.id);
  return row.content as KnowledgeContent;
});

const needsDraft = (d: DiscoveryDecision) => ["update", "missing", "lifecycle"].includes(d.outcome);
const allTasks = (run: Run) => query(db => db.select().from(tasks).where(eq(tasks.runId, run.id)).orderBy(tasks.taskKey));
const drafts = (run: Run) => query(db => db.select().from(proposals).where(eq(proposals.runId, run.id)).orderBy(proposals.id));

export const resolveDiscovery = (actor: Actor, input: ResolveDiscovery) =>
  mutate(actor, input.runId, "resolve:" + input.requestId, input, run => Effect.gen(function* () {
    if (run.status !== "analyzing") return yield* conflict("Run is not analyzing.");
    const entries = (run.baseline as Baseline).entries;
    const rows = yield* allTasks(run);
    const keys = new Set(rows.map(t => t.taskKey));
    const taskIds: string[] = [];
    const superseded = new Set<string>();
    for (const d of input.decisions) {
      if (!!d.taskId === !!d.workflowKey) return yield* invalid("Choose a task or a new workflow.");
      const row = rows.find(t => t.id === d.taskId);
      if (d.taskId && !row) return yield* absent(d.taskId);
      const taskKey = row?.taskKey ?? "workflow:" + d.workflowKey;
      const original: Candidate = row ? row.finding as Candidate : { reasons: [] };
      const version = original.version ?? 0;
      if ((d.expectedVersion ?? 0) !== version || (row ? taskIds.includes(row.id) : keys.has(taskKey)))
        return yield* conflict("Stale or duplicate task. Read its current version first.");
      const documentKey = d.documentKey ?? original.block?.slug;
      const blockId = d.blockId ?? original.block?.blockId;
      const entry = entries.find(e => e.slug === documentKey);
      if (original.block && (documentKey !== original.block.slug || blockId !== original.block.blockId))
        return yield* invalid("Candidate identity changed.");
      if (blockId && !original.block && (!entry || !(yield* pinnedContent(entry)).blocks.some(b => b.id === blockId)))
        return yield* invalid("Unknown block.");
      if (documentKey && !entry && d.outcome !== "missing") return yield* invalid("Unknown document.");
      if (needsDraft(d) && !documentKey) return yield* invalid("Choose a document.");
      if ((d.outcome === "missing" && !d.origin) || (!!d.origin && !needsDraft(d)) || (d.outcome === "lifecycle") !== !!d.lifecycle)
        return yield* invalid("Missing workflows require origin. Lifecycle changes require a state.");
      if (d.outcome === "uncertain" && !d.question) return yield* invalid("Ask a scoped question.");
      if (!d.paths.length && !["out_of_scope", "uncertain"].includes(d.outcome)) return yield* invalid("Supply evidence.");
      const finding = { ...original, version: version + 1, decision: { ...d, documentKey, blockId }, target: (run.config as Config).target };
      if (row) {
        if (row.status === "resolved") superseded.add(row.id);
        yield* query(db => db.update(tasks).set({ status: "resolved", finding }).where(eq(tasks.id, row.id)));
        taskIds.push(row.id);
      } else {
        const [created] = yield* query(db => db.insert(tasks).values({ runId: run.id, taskKey, finding, status: "resolved" }).returning());
        taskIds.push(created!.id);
        keys.add(taskKey);
      }
    }
    if (superseded.size) {
      for (const p of yield* drafts(run)) {
        if (!p.discarded && data(p).taskIds.some(id => superseded.has(id))) {
          yield* query(db => db.update(proposals).set({ discarded: true }).where(eq(proposals.id, p.id)));
        }
      }
    }
    const openTasks = rows.filter(t => t.status === "open" && !taskIds.includes(t.id)).length;
    return { runId: run.id, status: run.status, taskIds, openTasks };
  }));

type Proposal = SaveDiscoveryProposal & { changed: string[] };
type Draft = typeof proposals.$inferSelect;
const data = (row: Draft) => row.proposed as Proposal;
const decision = (row: typeof tasks.$inferSelect) => (row.finding as Candidate).decision;

export const saveDiscoveryProposal = (actor: Actor, input: SaveDiscoveryProposal) =>
  mutate(actor, input.runId, "save:" + input.requestId, input, run => Effect.gen(function* () {
    if (run.status !== "analyzing") return yield* conflict("Run is not analyzing.");
    const { documentKey, taskIds, reasons, parent, lifecycle } = input;
    const entry = (run.baseline as Baseline).entries.find(e => e.slug === documentKey);
    if ((entry?.revision ?? 0) !== input.baseRevision) return yield* conflict("Wrong baseline revision.");
    if (!entry && (yield* current(actor)).some(e => e.slug === documentKey)) return yield* conflict("Slug already exists.");
    if ((yield* drafts(run)).some(p => !p.discarded && p.documentKey === documentKey))
      return yield* conflict("Discard the previous proposal first.");
    const linked = new Map<string, DiscoveryDecision>();
    for (const row of yield* allTasks(run)) {
      const d = decision(row);
      if (d && needsDraft(d) && d.documentKey === documentKey && taskIds.includes(row.id)) linked.set(row.id, d);
    }
    if (linked.size !== taskIds.length || [...linked.values()].some(d => d.lifecycle && d.lifecycle !== lifecycle)
      || (lifecycle && ![...linked.values()].some(d => d.lifecycle === lifecycle))) return yield* invalid("Invalid proposal tasks or lifecycle.");
    const base = entry ? yield* pinnedContent(entry) : undefined;
    const original = base?.blocks ?? [];
    const config = run.config as Config;
    const blocks = input.blocks.map(b => ({ ...b, id: b.id ?? crypto.randomUUID() }));
    const changed: string[] = [];
    let prior = 0;
    for (const [i, block] of blocks.entries()) {
      const old = input.blocks[i]!.id ? original[prior++] : undefined;
      if (input.blocks[i]!.id && old?.id !== block.id) return yield* invalid("Preserve IDs and order.");
      if (old && contentHash(old) === contentHash(block)) continue;
      const explanation = reasons.find(r => r.blockIndex === i);
      const d = explanation && linked.get(explanation.taskId);
      if (!d || (d.blockId && d.blockId !== block.id) || (!d.blockId && old && d.outcome !== "update"))
        return yield* invalid("Explain every changed block with its own finding.");
      if (old?.sources.some(s => s.repository !== config.repo && !block.sources.some(src => contentHash(src) === contentHash(s))))
        return yield* invalid("Preserve other repositories' evidence.");
      for (const src of block.sources) {
        if (old?.sources.some(s => contentHash(s) === contentHash(src))) continue;
        if (config.target.kind !== "commit" || src.commit !== config.target.sha || src.repository !== config.repo ||
          !d.paths.includes(src.path) || !Schema.is(DiscoveryPath)(src.path)) return yield* invalid("Cite only assessed target sources.");
      }
      changed.push(block.id);
    }
    if (prior !== original.length || changed.length !== reasons.length) return yield* invalid("Missing block or redundant reason.");
    if (input.relationships?.length) {
      const baseline = run.baseline as Baseline;
      const local = new Set(baseline.entries.map(e => e.id));
      for (const edge of input.relationships) {
        if (!local.has(edge.targetEntryId) && !baseline.externalTargets?.[edge.targetEntryId])
          return yield* invalid("Unknown relationship target at run start. Start another run for new entries.");
      }
    }
    const relationships = yield* snapshotRelationships(actor.workspaceId, entry?.id ?? "", blocks, base?.relationships, input.relationships);
    const linksChanged = contentHash(relationships ?? []) !== contentHash(base?.relationships ?? []);
    for (const [id, d] of linked) {
      if (d.outcome !== "lifecycle" && !(linksChanged && d.outcome === "update" && d.blockId) && !reasons.some(r => r.taskId === id) &&
        !(d.blockId && changed.includes(d.blockId))) return yield* invalid("Unrepresented change.");
    }
    if (!changed.length && (!lifecycle || lifecycle === (base?.lifecycle ?? "active")) && !linksChanged && parent === entry?.parent && input.title === base?.title && input.kind === base?.kind)
      return yield* invalid("No change.");
    const [created] = yield* query(db => db.insert(proposals).values({
      runId: run.id, documentKey, entryId: entry?.id, baseRevision: entry?.revision,
      proposed: { ...input, blocks, changed },
    }).returning({ id: proposals.id }));
    return { runId: run.id, status: run.status, proposalId: created!.id, changed };
  }));

export const getDiscoveryProposal = (actor: Actor, input: GetDiscoveryProposal) => Effect.gen(function* () {
  const run = yield* lookup(actor, input.runId);
  const [row] = yield* query(db => db.select().from(proposals).where(and(eq(proposals.id, input.proposalId), eq(proposals.runId, run.id))));
  if (!row) return yield* absent(input.proposalId);
  const entry = (run.baseline as Baseline).entries.find(e => e.id === row.entryId);
  const live = yield* current(actor);
  const latest = live.find(e => e.slug === row.documentKey);
  const original = entry ? yield* pinnedContent(entry) : null;
  const proposed = data(row);
  const external = (run.baseline as Baseline).externalTargets;
  const externalTargets = [...new Set(proposed.relationships?.map(edge => edge.targetEntryId))].flatMap(id => {
    const pin = external?.[id];
    if (!pin) return [];
    const currentTarget = live.find(e => e.id === id);
    return [{ entryId: id, slug: pin.slug, revision: pin.revision, changed: !currentTarget || pin.hash !== contentHash(currentTarget) }];
  });
  return { ...row, original, entry, externalTargets, relationshipWarnings: relationshipWarnings(proposed.blocks, proposed.relationships), target: (run.config as Config).target,
    baselineChanged: contentHash([entry]) !== contentHash([latest]) || externalTargets.some(t => t.changed),
    diff: proposed.changed.map(id => ({ id, before: original?.blocks.find(b => b.id === id) ?? null,
      after: proposed.blocks.find(b => b.id === id) })) };
});

export const discardDiscoveryProposals = (actor: Actor, input: DiscardDiscoveryProposals) =>
  mutate(actor, input.runId, "discard:" + input.requestId, input, run => Effect.gen(function* () {
    if (!["analyzing", "completed"].includes(run.status)) return yield* conflict("Cannot discard now.");
    const selected = (yield* drafts(run)).filter(p => !p.discarded && !p.appliedRevision && input.proposalIds.includes(p.id));
    if (input.proposalIds.some(id => !selected.some(p => p.id === id)))
      return yield* conflict("Unknown, applied or discarded proposal.");
    if (selected.length !== input.proposalIds.length) return yield* invalid("Unknown or discarded proposal.");
    if (run.status === "analyzing") {
      const reopen = new Set(selected.flatMap(p => data(p).taskIds));
      for (const task of yield* allTasks(run)) if (reopen.has(task.id)) {
        const { block, reasons, gap, version = 0 } = task.finding as Candidate;
        yield* query(db => db.update(tasks).set({ status: "open", finding: { block, reasons, gap, version: version + 1 } }).where(eq(tasks.id, task.id)));
      }
    }
    for (const row of selected) {
      yield* query(db => db.update(proposals).set({ discarded: true }).where(eq(proposals.id, row.id)));
    }
    return { runId: run.id, status: run.status, accepted: selected.length };
  }));

type Completion = { coverage: string; proposalIds: string[]; gaps: readonly string[]; inventoryComplete: boolean };
function report(rows: (typeof tasks.$inferSelect)[], selected: Draft[]) {
  const attention = new Map<string, { key: string; text: string; taskIds: string[] }>();
  const maintenance = new Map<string, { taskId: string; outcome: string; documentKey: string; blockId: string }>();
  const changed = new Set(selected.flatMap(p => data(p).changed.map(id => p.documentKey + ":" + id)));
  for (const row of rows) {
    const d = decision(row)!;
    if (d.question) {
      const q = attention.get(d.question.key) ?? { ...d.question, taskIds: [] as string[] };
      q.taskIds.push(row.id);
      attention.set(q.key, q);
    }
    const key = d.documentKey + ":" + d.blockId;
    if (d.documentKey && d.blockId && !changed.has(key) &&
        (d.outcome === "evidence_only" || (d.outcome === "unchanged" && !maintenance.has(key)))) {
      maintenance.set(key, { documentKey: d.documentKey, blockId: d.blockId, taskId: row.id, outcome: d.outcome });
    }
  }
  // One proposal per document. Keep mixed origins visible without double counting.
  const decisions = new Map(rows.map(row => [row.id, decision(row)!]));
  const documents = selected.map(p => {
    const draft = data(p);
    const origins = [...new Set(draft.taskIds.map(id => decisions.get(id)!.origin ?? "new"))].sort();
    const group = origins.includes("unknown") ? "attention" : origins.includes("new") ? "product" : "knowledge_gap";
    return { group, origins, proposalId: p.id, documentKey: p.documentKey, taskIds: draft.taskIds,
      appliedRevision: p.appliedRevision, outcome: draft.lifecycle ?? (p.entryId ? "update" : "missing"), discarded: p.discarded, changed: draft.changed };
  });
  const products = documents.filter(d => d.group === "product");
  const knowledgeGaps = documents.filter(d => d.group === "knowledge_gap");
  const unknown = documents.filter(d => d.group === "attention");
  return {
    totals: { products: products.length, knowledgeGaps: knowledgeGaps.length, attention: attention.size + unknown.length, maintenance: maintenance.size },
    items: [...products, ...knowledgeGaps, ...unknown, ...[...attention.values()].map(q => ({ group: "attention", ...q })),
      ...[...maintenance.values()].map(m => ({ group: "maintenance", ...m }))],
  };
}

const complete = (run: Run, input: FinishDiscovery) => Effect.gen(function* () {
  if (run.status !== "analyzing") return yield* conflict("Seal the manifest and resume first.");
  const { target, scope, comparison } = run.config as Config;
  if (target.kind === "working_tree" && input.fingerprint !== target.fingerprint)
    return yield* conflict("Local target missing or changed.");
  const rows = yield* allTasks(run);
  const selected = (yield* drafts(run)).filter(p => !p.discarded);
  const linked = new Set(selected.flatMap(p => data(p).taskIds));
  const baseline = run.baseline as Baseline;
  let partial = !!input.gaps?.length || (!baseline.groups.length && comparison === "citations");
  for (const row of rows) {
    const d = decision(row);
    if (!d || (needsDraft(d) && !linked.has(row.id))) return yield* conflict("Outstanding task or proposal: " + row.id);
    if (d.origin === "unknown" || d.outcome === "uncertain" || d.outcome === "out_of_scope" || d.question ||
      (row.finding as Candidate).reasons.some(r => r.status === "unavailable")) partial = true;
  }
  const parents = new Map(baseline.entries.map(e => [e.slug, e.parent]));
  for (const p of selected) parents.set(p.documentKey, data(p).parent);
  for (const p of selected) {
    const seen = new Set<string>();
    let slug: string | null = p.documentKey;
    while (slug) {
      if (seen.has(slug) || !parents.has(slug)) return yield* invalid("Missing parent or cycle.");
      seen.add(slug);
      if (scope.kind === "module" && slug === scope.slug) break;
      slug = parents.get(slug) ?? null;
    }
    if (scope.kind === "module" && p.documentKey === scope.slug &&
        data(p).parent !== baseline.entries.find(e => e.slug === scope.slug)?.parent) return yield* invalid("Cannot move scope root.");
    if (scope.kind === "module" && !seen.has(scope.slug)) return yield* invalid("Outside module.");
  }
  const completion: Completion = {
    coverage: partial ? "partial" : input.inventoryComplete ? "full" : "sources_only",
    proposalIds: selected.map(p => p.id), inventoryComplete: !!input.inventoryComplete, gaps: input.gaps ?? [],
  };
  yield* query(db => db.update(runs).set({ manifest: { ...run.manifest as object, completion } }).where(eq(runs.id, run.id)));
  return { runId: run.id, status: "completed", coverage: completion.coverage, totals: report(rows, selected).totals };
});

// Internal transaction primitives shared with the publishing path.
export const discoveryStore = { pin, mutate, lookup, current, drafts, allTasks, decision, data, pinnedContent, subtree };
export type { Run, Config, Baseline, Completion, Candidate };
