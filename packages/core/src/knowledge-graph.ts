import { InvalidInput, type KnowledgeContent, KnowledgeRelationship } from "@specline/contract";
import { and, inArray } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { query, schema } from "./db/index.ts";
import { contentHash, scope } from "./snapshots.ts";

const invalid = (reason: string) => new InvalidInput({ reason });
const key = (edge: KnowledgeRelationship) => [edge.type, edge.targetEntryId, edge.blockId].join(":");

// An omitted list carries old fingerprints forward. Only explicit reassessment
// binds a relationship to the current source block. Order has no graph meaning.
export const snapshotRelationships = (
  workspaceId: string,
  entryId: string,
  blocks: KnowledgeContent["blocks"],
  previous: KnowledgeContent["relationships"],
  replacement: readonly KnowledgeRelationship[] | undefined,
) => Effect.gen(function* () {
  const support = new Map(blocks.map(block => [block.id, block]));
  if (replacement === undefined) {
    if (previous?.some(edge => !support.has(edge.blockId)))
      return yield* invalid("Remove or reassign relationships before deleting their supporting block.");
    return previous;
  }
  if (!replacement.length) return undefined;
  const seen = new Set<string>();
  const targets = new Set<string>();
  const edges = [];
  for (const edge of replacement) {
    if (!Schema.is(KnowledgeRelationship)(edge) || edge.targetEntryId === entryId || seen.has(key(edge)))
      return yield* invalid("Use distinct relationships to other entries, each with a reason.");
    const block = support.get(edge.blockId);
    if (!block || block.evidence === "unknown" || !block.sources.length)
      return yield* invalid("Each relationship needs a supporting block with sources in this entry.");
    seen.add(key(edge));
    targets.add(edge.targetEntryId);
    const { type, targetEntryId, blockId, reason } = edge;
    edges.push({ type, targetEntryId, blockId, reason, blockHash: contentHash(block) });
  }
  const { entries } = schema;
  const matches = yield* query(db => db.select({ id: entries.id }).from(entries)
    .where(and(scope(workspaceId, "knowledge"), inArray(entries.id, [...targets]))));
  if (matches.length !== targets.size) return yield* invalid("Unknown Knowledge target in this workspace.");
  return edges.sort((a, b) => key(a).localeCompare(key(b)));
});

// A weak match is a cue to inspect the citation, never a semantic verdict.
// Count each term once. Avoid scoring short reasons and unsegmented text.
const terms = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);
type Support = { id?: string; title: string; content: string };

export function weakReasonMatch(block: Support, reason: string) {
  const tokens = terms(reason);
  if (tokens.size < 4) return false;
  const evidence = terms(block.title + " " + block.content);
  if (!evidence.size) return false;
  const overlap = [...tokens].filter(token => evidence.has(token)).length;
  return overlap / tokens.size < 0.4;
}

export function relationshipWarnings(blocks: readonly Support[], relationships?: readonly KnowledgeRelationship[]) {
  const byId = new Map(blocks.map(b => [b.id, b]));
  return (relationships ?? []).flatMap(({ blockId, targetEntryId, type, reason }) => {
    const block = byId.get(blockId);
    return block && weakReasonMatch(block, reason)
      ? [{ blockId, targetEntryId, type, issue: "weak_reason_match" as const }]
      : [];
  });
}
