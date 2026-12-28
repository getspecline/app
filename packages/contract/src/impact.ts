import * as S from "effect/Schema";

const entryId = S.String.check(S.isPattern(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/));

/** Confirm owners through read_context. Slugs and result positions are not identities. */
export const TraceImpact = S.Struct({
  entryIds: S.Array(entryId).check(S.isMinLength(1), S.isMaxLength(30)),
  searchEntryIds: S.optional(S.Array(entryId).check(S.isMaxLength(10))),
  depth: S.optional(S.Literals([1, 2])),
  limit: S.optional(S.Int.check(S.isBetween({ minimum: 1, maximum: 30 }))),
  includeRemoved: S.optional(S.Boolean),
});
export type TraceImpact = typeof TraceImpact.Type;
