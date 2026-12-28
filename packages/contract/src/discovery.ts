import { KnowledgeWrite } from "./knowledge.ts";
import * as S from "effect/Schema";

const id = S.String.check(S.isPattern(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/));
const key = S.String.check(S.isPattern(/^[a-zA-Z0-9_-]{1,100}$/));
const sha = S.String.check(S.isPattern(/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/));
const digest = S.String.check(S.isPattern(/^[a-f0-9]{64}$/));
export const DiscoveryRepository = S.String.check(S.isMaxLength(200), S.isPattern(/^(?:https:\/\/[\w.-]+\/)?[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/));
const branch = S.String.check(S.isMaxLength(200), S.isPattern(/^[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/));
// Reject control characters in every path component.
// oxlint-disable-next-line no-control-regex
export const DiscoveryPath = S.String.check(S.isMaxLength(500), S.isPattern(/^(?!.*(?:^|\/)(?:\.{1,2}|\.env(?!\.example$)(?:\.[^/]*)?)(?:\/|$))[^/\\:\x00-\x1f]+(?:\/[^/\\:\x00-\x1f]+)*$/));
const count = S.Int.check(S.isBetween({ minimum: 0, maximum: 1000000 }));
const Target = S.Union([
  S.Struct({ kind: S.Literal("commit"), sha }),
  S.Struct({ kind: S.Literal("working_tree"), head: sha, fingerprint: digest }),
]);
export const StartDiscovery = S.Struct({
  requestId: key, resumeRunId: S.optional(id), target: Target, purpose: S.optional(S.Literals(["preview", "publish"])),
  repo: S.optional(DiscoveryRepository), branch: S.optional(branch), comparison: S.optional(S.Literals(["citations", "diff", "inventory"])),
  base: S.optional(sha),
  scope: S.optional(S.Union([S.Struct({ kind: S.Literal("repository") }), S.Struct({ kind: S.Literal("module"), slug: branch })])),
});
export type StartDiscovery = typeof StartDiscovery.Type;

export const DiscoveryState = S.Struct({
  repo: S.optional(DiscoveryRepository), branch: S.optional(branch), runId: S.optional(id), cursor: S.optional(S.String.check(S.isMaxLength(150))),
  status: S.optional(S.Literals(["collecting", "paused", "analyzing", "cancelled", "completed"])),
  section: S.optional(S.Literals(["sources", "tasks", "batches", "entry", "summary", "report"])), entryId: S.optional(id), taskId: S.optional(id),
});
export type DiscoveryState = typeof DiscoveryState.Type;

export const DiscoveryChange = S.Struct({
  path: DiscoveryPath, oldPath: S.optional(DiscoveryPath), groupId: S.optional(digest),
  status: S.Literals(["added", "modified", "renamed", "deleted", "same", "unavailable"]),
});
export type DiscoveryChange = typeof DiscoveryChange.Type;
export const SubmitChanges = S.Struct({
  runId: id, batchId: key, batchNo: count, items: S.Array(DiscoveryChange).check(S.isMaxLength(100)),
  seal: S.optional(S.Struct({ batches: count, count, hash: digest })),
});
export type SubmitChanges = typeof SubmitChanges.Type;
const note = S.String.check(S.isPattern(/\S/), S.isMaxLength(600));
export const FinishDiscovery = S.Struct({
  runId: id, requestId: key, action: S.Literals(["pause", "cancel", "finish"]),
  fingerprint: S.optional(digest), inventoryComplete: S.optional(S.Boolean), gaps: S.optional(S.Array(note).check(S.isMaxLength(50))),
});
export type FinishDiscovery = typeof FinishDiscovery.Type;

const mutation = { runId: id, requestId: key };
const documentKey = KnowledgeWrite.fields.slug;
const lifecycle = S.Literals(["active", "deprecated", "removed"]);
export const DiscoveryDecision = S.Struct({
  expectedVersion: S.optional(count), taskId: S.optional(id), workflowKey: S.optional(key),
  documentKey: S.optional(documentKey), blockId: S.optional(S.String.check(S.isMinLength(1), S.isMaxLength(200))),
  outcome: S.Literals(["update", "missing", "lifecycle", "unchanged", "evidence_only", "uncertain", "out_of_scope"]),
  behaviorChanged: S.optional(S.Boolean), reason: note, paths: S.Array(DiscoveryPath).check(S.isMaxLength(20)),
  origin: S.optional(S.Literals(["new", "existing", "unknown"])), lifecycle: S.optional(lifecycle),
  closesFollowupId: S.optional(id), question: S.optional(S.Struct({ key, text: note, targetRepo: S.optional(DiscoveryRepository) })),
});
export type DiscoveryDecision = typeof DiscoveryDecision.Type;
export const ResolveDiscovery = S.Struct({
  ...mutation, decisions: S.Array(DiscoveryDecision).check(S.isMinLength(1), S.isMaxLength(20)),
});
export type ResolveDiscovery = typeof ResolveDiscovery.Type;
export const SaveDiscoveryProposal = S.Struct({
  ...mutation, documentKey, baseRevision: count, parent: S.NullOr(documentKey),
  title: KnowledgeWrite.fields.title, kind: KnowledgeWrite.fields.kind,
  relationships: KnowledgeWrite.fields.relationships, blocks: KnowledgeWrite.fields.blocks, lifecycle: S.optional(lifecycle),
  taskIds: S.Array(id).check(S.isMinLength(1), S.isMaxLength(100)),
  reasons: S.Array(S.Struct({ blockIndex: count, taskId: id })).check(S.isMaxLength(100)),
});
export type SaveDiscoveryProposal = typeof SaveDiscoveryProposal.Type;
export const GetDiscoveryProposal = S.Struct({ runId: id, proposalId: id });
export type GetDiscoveryProposal = typeof GetDiscoveryProposal.Type;
export const DiscardDiscoveryProposals = S.Struct({
  ...mutation, proposalIds: S.Array(id).check(S.isMinLength(1), S.isMaxLength(100)),
});
export type DiscardDiscoveryProposals = typeof DiscardDiscoveryProposals.Type;

export const ConfigureDiscovery = S.Struct({ repo: DiscoveryRepository, branch, expectedGeneration: count });
export type ConfigureDiscovery = typeof ConfigureDiscovery.Type;
export const ReviewDiscovery = S.Struct({
  runId: id, sha, proposalIds: S.Array(id).check(S.isMaxLength(100)),
  includeMaintenance: S.optional(S.Boolean), followupTaskIds: S.optional(S.Array(id).check(S.isMaxLength(100))),
});
export type ReviewDiscovery = typeof ReviewDiscovery.Type;
export const ApplyDiscovery = S.Struct({ ...ReviewDiscovery.fields, requestId: key, reviewHash: digest });
export type ApplyDiscovery = typeof ApplyDiscovery.Type;
