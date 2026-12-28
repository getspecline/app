import { and, eq, inArray } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { query, schema } from "./db/index.ts";
import type { Candidate } from "./discovery.ts";

export type Check = {
  repository: string; blockHash: string; sha: string; at: string; paths: readonly string[];
  moves: { oldPath: string; path: string }[];
};

export const loadDiscoveryChecks = (workspaceId: string, entryIds: string[]) => Effect.gen(function* () {
  const result = new Map<string, Check[]>();
  if (!entryIds.length) return result;
  const { discoveryChecks: checks, discoveryRepositories: repos, discoveryTasks: tasks } = schema;
  const rows = yield* query(db => db.select({ check: checks, repository: repos.identity, finding: tasks.finding })
    .from(checks).innerJoin(repos, eq(repos.id, checks.repositoryId)).innerJoin(tasks, eq(tasks.id, checks.taskId))
    .where(and(eq(repos.workspaceId, workspaceId), inArray(checks.entryId, entryIds)))
    .orderBy(checks.createdAt, checks.taskId));
  for (const { check, repository, finding } of rows) {
    const { reasons, decision } = finding as Candidate;
    const paths = decision!.paths;
    const moves = reasons.flatMap(r => r.status === "renamed" && r.oldPath && paths.includes(r.path)
      ? [{ oldPath: r.oldPath, path: r.path }] : []);
    const key = check.entryId + ":" + check.blockId;
    const list = result.get(key) ?? [];
    list.push({ repository, blockHash: check.blockHash, sha: check.sha, at: check.createdAt.toISOString(), paths, moves });
    result.set(key, list);
  }
  return result;
});

// A check never rewrites the original snapshot or attests to other citations.
export function currentSource(source: { repository: string; path: string; commit: string }, hash: string, checks: Check[]) {
  let { path, commit } = source;
  for (const check of checks) {
    if (check.repository !== source.repository || check.blockHash !== hash) continue;
    const move = check.moves.find(m => m.oldPath === path);
    if (move) path = move.path;
    if (check.paths.includes(path)) commit = check.sha;
  }
  return { repository: source.repository, path, commit };
}
