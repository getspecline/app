import * as S from "effect/Schema";

const label = S.String.check(S.isMinLength(1), S.isMaxLength(200));
const source = S.Struct({
  repository: label,
  path: S.String.check(S.isMaxLength(500)),
  commit: label,
  symbol: S.optional(label),
  explanation: S.optional(S.String.check(S.isPattern(/\S/), S.isMaxLength(280))),
});
const fields = {
  title: label,
  type: S.Literals(["description", "behaviour", "rule", "flow", "edge_case", "data", "implementation", "unknown"]),
  content: S.String.check(S.isMinLength(1), S.isMaxLength(20000)),
  evidence: S.Literals(["direct", "inferred", "unknown"]),
  sources: S.Array(source).check(S.isMaxLength(20)),
};
const slug = S.String.check(S.isPattern(/^[a-z0-9]+(-[a-z0-9]+)*$/), S.isMaxLength(120));
const kind = S.Literals(["general", "module", "domain", "feature", "capability", "entity", "service", "integration", "concept"]);
const placement = { parentSlug: S.NullOr(slug), relatedSlugs: S.Array(slug) };
const entryId = S.String.check(S.isPattern(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/));
export const KnowledgeLifecycle = S.Literals(["active", "deprecated", "removed"]);
export type KnowledgeLifecycle = typeof KnowledgeLifecycle.Type;
export const KnowledgeRelationship = S.Struct({
  type: S.Literals(["requires", "governed_by", "triggers"]),
  targetEntryId: entryId,
  blockId: label,
  reason: S.String.check(S.isPattern(/\S/), S.isMaxLength(600)),
});
export type KnowledgeRelationship = typeof KnowledgeRelationship.Type;
const storedRelationship = S.Struct({
  ...KnowledgeRelationship.fields,
  blockHash: S.String.check(S.isPattern(/^[a-f0-9]{64}$/)),
});
export const KnowledgeMove = S.Struct({ parentSlug: S.NullOr(slug), expectedParentSlug: S.NullOr(slug) });
export const KnowledgeWrite = S.Struct({
  slug,
  expectedRevision: S.Number,
  relationships: S.optional(S.Array(KnowledgeRelationship).check(S.isMaxLength(100))),
  parentSlug: S.optional(S.NullOr(slug)),
  relatedSlugs: S.optional(S.Array(slug).check(S.isMaxLength(100))),
  title: label,
  kind,
  blocks: S.Array(S.Struct({ ...fields, id: S.optional(label) })).check(S.isMinLength(1), S.isMaxLength(100)),
});
export type KnowledgeWrite = typeof KnowledgeWrite.Type;
export const KnowledgeContent = S.Struct({
  schemaVersion: S.Literal(1),
  relationships: S.optional(S.Array(storedRelationship)),
  lifecycle: S.optional(KnowledgeLifecycle),
  title: label,
  kind,
  blocks: S.Array(S.Struct({ ...fields, id: label })),
});
export type KnowledgeContent = typeof KnowledgeContent.Type;
export const KnowledgeItem = S.Struct({ slug, lifecycle: S.optional(KnowledgeLifecycle), number: S.Number, latest: S.Number, updatedAt: S.String, title: label, kind, ...placement });
export type KnowledgeItem = typeof KnowledgeItem.Type;
export const DriftWarning = S.Struct({
  id: S.String, blockId: S.String, status: S.Literals(["changed", "possible_regression"]),
  verifiedRevision: S.Number, changedRevision: S.Number, runId: S.String, proposalId: S.String, reason: S.String,
});
export type DriftWarning = typeof DriftWarning.Type;
export const KnowledgeView = S.Struct({
  checks: S.Array(S.Struct({
    blockId: S.String, sourceIndex: S.Number, repository: S.String, originalPath: S.String,
    path: S.String, commit: S.String, checkedAt: S.String,
  })),
  warnings: S.Array(DriftWarning),
  entryId,
  ...placement,
  slug,
  number: S.Number,
  latest: S.Number,
  revisions: S.Array(S.Struct({ revision: S.Number, at: S.String, by: S.String, content: KnowledgeContent })),
  repositories: S.Record(S.String, S.String),
  verified: S.Array(S.Struct({ mine: S.Boolean, blockId: S.String, name: S.String, revision: S.Number })),
});
export type KnowledgeView = typeof KnowledgeView.Type;
