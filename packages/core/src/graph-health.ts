import { type Actor, GraphHealth, InvalidInput } from "@specline/contract";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { driftWarnings } from "./drift.ts";
import { currentGraph, step } from "./impact.ts";
import { weakReasonMatch } from "./knowledge-graph.ts";

/** One read-only review queue across the current workspace. Counts precede pagination. */
export const graphHealth = (actor: Actor, input: GraphHealth) => Effect.gen(function* () {
  if (!Schema.is(GraphHealth)(input)) return yield* new InvalidInput({ reason: "Invalid graph health page." });
  const { offset = 0, limit = 20 } = input;
  const nodes = yield* currentGraph(actor);
  const owners = nodes.filter(node => node.relationships.length);
  const byId = new Map(nodes.map(node => [node.entryId, node]));
  const warnings = yield* driftWarnings(actor, owners.map(node => node.slug));
  const counts = { missing_target: 0, removed_owner: 0, removed_target: 0, stale: 0, disputed: 0, uncertain: 0, weak_reason_match: 0 };
  const types = { requires: 0, governed_by: 0, triggers: 0 };
  const issues = owners.flatMap(owner => {
    const alerts = (warnings.get(owner.slug) ?? []).filter(w => w.changedRevision <= owner.revision);
    return owner.relationships.flatMap(edge => {
      types[edge.type]++;
      const target = byId.get(edge.targetEntryId);
      const status = target ? step(owner, target, edge, "outgoing", alerts).status : "missing_target";
      const block = owner.blocks.find(b => b.id === edge.blockId);
      if (status === "supported" && (!block || !weakReasonMatch(block, edge.reason))) return [];
      const issue = status === "supported" ? "weak_reason_match" : status;
      counts[issue]++;
      return [{ issue, type: edge.type, reason: edge.reason, slug: owner.slug, entryId: owner.entryId,
        revision: owner.revision, blockId: edge.blockId, heading: block?.title,
        target: target ? { entryId: target.entryId, slug: target.slug, revision: target.revision } : null }];
    });
  });
  // Prioritize structural issues over lexical hints without changing the order of peers.
  issues.sort((a, b) => Number(a.issue === "weak_reason_match") - Number(b.issue === "weak_reason_match"));
  return {
    entries: nodes.length, owners: owners.length, relationships: types.requires + types.governed_by + types.triggers,
    types, counts, total: issues.length, items: issues.slice(offset, offset + limit),
    nextOffset: offset + limit < issues.length ? offset + limit : null,
    guidance: "Review each reason against its source block and the target. Weak term overlap is advisory. No warnings does not prove correctness or coverage.",
  };
});
