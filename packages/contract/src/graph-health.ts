import * as S from "effect/Schema";

export const GraphHealth = S.Struct({
  offset: S.optional(S.Int.check(S.isBetween({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }))),
  limit: S.optional(S.Int.check(S.isBetween({ minimum: 1, maximum: 50 }))),
});
export type GraphHealth = typeof GraphHealth.Type;
