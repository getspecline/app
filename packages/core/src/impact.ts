import { type Actor, type KnowledgeContent, InvalidInput, NotFound, TraceImpact } from "@specline/contract";
import { and, eq, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { query, schema } from "./db/index.ts";
import { type DriftWarning, driftWarnings } from "./drift.ts";
import { contentHash, scope } from "./snapshots.ts";

const { entries, snapshots } = schema;
type Block = KnowledgeContent["blocks"][number];
type Relationship = NonNullable<KnowledgeContent["relationships"]>[number];

// Project only the supporting blocks. Legacy snapshots and unrelated documents
// contribute identifiers and titles, never their complete text.
export const currentGraph = (actor: Actor) => query(db => db.select({
  entryId: entries.id, slug: entries.slug, revision: entries.latest,
  title: sql<string>`${snapshots.content}->>'title'`,
  lifecycle: sql<NonNullable<KnowledgeContent["lifecycle"]>>`coalesce(${snapshots.content}->>'lifecycle', 'active')`,
  relationships: sql<Relationship[]>`coalesce(${snapshots.content}->'relationships', '[]'::jsonb)`,
  blocks: sql<Block[]>`coalesce((select jsonb_agg(b)
    from jsonb_array_elements(${snapshots.content}->'blocks') b where b->>'id' in
      (select r->>'blockId' from jsonb_array_elements(${snapshots.content}->'relationships') r)), '[]'::jsonb)`,
  verified: sql<string[]>`array(select v.block_id from ${schema.verifications} v where v.entry_id=${entries.id})`,
}).from(entries).innerJoin(snapshots, and(eq(entries.id, snapshots.entryId), eq(entries.latest, snapshots.revision)))
  .where(scope(actor.workspaceId, "knowledge")).orderBy(entries.number));

type Node = Effect.Success<ReturnType<typeof currentGraph>>[number];

export function step(owner: Node, target: Node, edge: Relationship, direction: "incoming" | "outgoing",
  warnings: DriftWarning[]) {
  const block = owner.blocks.find(b => b.id === edge.blockId);
  const status = target.lifecycle === "removed" ? "removed_target"
    : owner.lifecycle === "removed" ? "removed_owner"
    : !block || edge.blockHash !== contentHash(block) ? "stale"
    : warnings.some(w => w.blockId === edge.blockId) ? "disputed"
    : block.evidence !== "direct" || !block.sources.length ? "uncertain" : "supported";
  return {
    type: edge.type, direction, reason: edge.reason, status,
    ownerEntryId: owner.entryId, targetEntryId: target.entryId,
    slug: owner.slug, revision: owner.revision, blockId: edge.blockId, heading: block?.title,
    evidence: block?.evidence, blockVerified: owner.verified.includes(edge.blockId),
    source: block?.sources[0], sourceCount: block?.sources.length ?? 0,
  } as const;
}
type Step = ReturnType<typeof step>;
type Path = { rootId: string; steps: Step[] };
const maxPathsPerEntry = 4;

/** Find dependents first. Keep alternative reasons, but never expand a disputed or stale link. */
export const traceImpact = (actor: Actor, input: TraceImpact) => Effect.gen(function* () {
  if (!Schema.is(TraceImpact)(input)) return yield* new InvalidInput({ reason: "Invalid entry IDs, depth or limit." });
  const { depth = 1, limit = 30, includeRemoved = false } = input;
  const roots = new Set(input.entryIds);
  const nodes = yield* currentGraph(actor);
  const byId = new Map(nodes.map(node => [node.entryId, node]));
  for (const id of roots) if (!byId.has(id)) return yield* new NotFound({ what: "knowledge", id });
  const search = [...new Set(input.searchEntryIds)];
  for (const id of search) {
    const node = byId.get(id);
    if (!node || (!includeRemoved && node.lifecycle === "removed")) return yield* new NotFound({ what: "knowledge", id });
  }
  const connected = new Set([...roots, ...search]);
  for (const owner of nodes) {
    if (owner.relationships.length) connected.add(owner.entryId);
    for (const edge of owner.relationships) connected.add(edge.targetEntryId);
  }
  const warnings = yield* driftWarnings(actor, nodes.filter(n => connected.has(n.entryId)).map(n => n.slug));
  const open = (node: Node) => (warnings.get(node.slug) ?? []).filter(w => w.changedRevision <= node.revision);
  const links = new Map<string, { next: Node; via: Step }[]>();
  function connect(from: Node, next: Node, via: Step) {
    const list = links.get(from.entryId) ?? [];
    list.push({ next, via });
    links.set(from.entryId, list);
  }
  for (const owner of nodes) {
    if (!includeRemoved && owner.lifecycle === "removed") continue;
    for (const edge of owner.relationships) {
      const target = byId.get(edge.targetEntryId);
      if (!target) continue;
      const issues = open(owner);
      connect(target, owner, step(owner, target, edge, "incoming", issues));
      // A broken reference warrants a warning even for a normally one-way dependency.
      if (edge.type === "triggers" || target.lifecycle === "removed")
        connect(owner, target, step(owner, target, edge, "outgoing", issues));
    }
  }

  // Under a small output budget show usable paths before unresolved evidence.
  for (const list of links.values()) {
    list.sort((a, b) => Number(b.via.status === "supported") - Number(a.via.status === "supported"));
  }
  const paths = new Map<string, Path[]>();
  const unlinked = new Set(roots);
  let truncated = false;
  const queue = [...roots].map(rootId => ({ rootId, at: rootId, steps: [] as Step[] }));
  for (const { rootId, at, steps } of queue) {
    for (const { next, via } of links.get(at) ?? []) {
      if (roots.has(next.entryId) || next.entryId === at) continue;
      unlinked.delete(rootId);
      const prior = paths.get(next.entryId);
      if (prior ? prior.length >= maxPathsPerEntry : paths.size >= limit) {
        truncated = true;
        continue;
      }
      const path = { rootId, steps: [...steps, via] };
      if (prior) prior.push(path);
      else paths.set(next.entryId, [path]);
      if (path.steps.length < depth && via.status === "supported") queue.push({ ...path, at: next.entryId });
    }
  }
  const describe = (id: string) => {
    const { entryId, slug, revision, title, lifecycle } = byId.get(id)!;
    const issues = open(byId.get(id)!);
    return { entryId, slug, revision, title, lifecycle, warningCount: issues.length, warnings: issues.slice(0, 3) };
  };
  // Keep the complete graph response for inspection. Only a supported direct
  // path grants priority. A root may reappear as a search hit if misidentified.
  const direct = new Set([...paths].filter(([, alternatives]) =>
    alternatives.some(path => path.steps.length === 1 && path.steps[0]!.status === "supported")).map(([id]) => id));
  const budget = Math.min(5, limit);
  const selected = [...new Set([...direct, ...search])].slice(0, budget);
  const shortlist = selected.map(id => {
    const rank = search.indexOf(id);
    return { ...describe(id), supported: direct.has(id), searchRank: rank < 0 ? null : rank + 1, root: roots.has(id) };
  });
  const displaced = search.slice(0, budget).filter(id => !selected.includes(id));
  return {
    ...(input.searchEntryIds ? { shortlist, displaced } : {}),
    roots: [...roots].map(describe), depth, truncated, unlinked: [...unlinked],
    results: [...paths].map(([id, alternatives]) => ({ ...describe(id), paths: alternatives })),
    guidance: "Recorded dependencies only. Check supporting blocks and code. Use search_context for gaps.",
  };
});
