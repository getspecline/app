import { type Actor, Conflict, InvalidInput } from "@specline/contract";
import { and, eq, inArray, isNull } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { query, schema } from "./db/index.ts";
import type { Candidate, Config } from "./discovery.ts";

const { discoveryFollowups: links, discoveryRepositories: repos, discoveryRuns: runs, discoveryTasks: tasks } = schema;
const invalid = (reason: string) => new InvalidInput({ reason });
const pending = (actor: Actor, repo: string) => and(
  eq(repos.workspaceId, actor.workspaceId), eq(links.targetRepo, repo), isNull(links.closingTaskId),
);

// Follow-ups are attached to a workspace through their immutable source run.
// A later empty diff in the target must not hide an outstanding question.
export const pendingFollowups = (actor: Actor, repo: string) => Effect.gen(function* () {
  const rows = yield* query(db => db.select({
    id: links.id, sourceRepo: repos.identity, sourceRunId: runs.id, sourceTaskId: tasks.id,
    config: runs.config, finding: tasks.finding,
  }).from(links).innerJoin(tasks, eq(tasks.id, links.sourceTaskId))
    .innerJoin(runs, eq(runs.id, tasks.runId)).innerJoin(repos, eq(repos.id, runs.repositoryId))
    .where(pending(actor, repo)).orderBy(links.createdAt, links.id));
  return rows.map(({ config, finding, ...info }) => {
    const { target } = config as Config;
    const { documentKey, blockId, reason, question, paths } = (finding as Candidate).decision!;
    return { ...info, sourceSha: target.kind === "commit" ? target.sha : undefined, documentKey, blockId, reason, question, paths };
  });
});

// Called only inside Apply under its run and workspace locks. Re-read the
// selected task IDs in scope so no foreign task can be bound to either end.
export const applyFollowups = (actor: Actor, runId: string, repoIdentity: string, sha: string,
  rows: (typeof tasks.$inferSelect)[]) => Effect.gen(function* () {
  const opened: string[] = [], closed: string[] = [];
  if (!rows.length) return { opened, closed };
  const selected = yield* query(db => db.select({ id: tasks.id, finding: tasks.finding, config: runs.config })
    .from(tasks).innerJoin(runs, eq(runs.id, tasks.runId)).innerJoin(repos, eq(repos.id, runs.repositoryId))
    .where(and(eq(repos.workspaceId, actor.workspaceId), eq(repos.identity, repoIdentity),
      eq(runs.id, runId), eq(runs.status, "completed"), eq(tasks.status, "resolved"),
      inArray(tasks.id, rows.map(row => row.id)))).orderBy(tasks.id));
  if (selected.length !== rows.length) return yield* invalid("Unknown or duplicate follow-up task.");
  const { target, purpose } = selected[0]!.config as Config;
  if (purpose !== "publish" || target.kind !== "commit" || target.sha !== sha)
    return yield* invalid("Follow-ups require this repository's publication commit.");
  for (const { id, finding } of selected) {
    const { decision, reasons, gap } = finding as Candidate;
    if (!decision) return yield* invalid("Missing decision.");
    const { question, closesFollowupId } = decision;
    if (closesFollowupId) {
      if (question || gap || !decision.paths.length || decision.origin === "unknown" ||
        ["uncertain", "out_of_scope"].includes(decision.outcome) ||
        reasons.some(r => r.status === "unavailable" || r.status === "deleted" || !decision.paths.includes(r.path)))
        return yield* invalid("Closing a follow-up requires a conclusive assessment with local evidence.");
      const [done] = yield* query(db => db.update(links).set({ closingTaskId: id, closedAt: new Date() })
        .where(and(eq(links.id, closesFollowupId), eq(links.targetRepo, repoIdentity), isNull(links.closingTaskId),
          inArray(links.sourceTaskId, db.select({ id: tasks.id }).from(tasks).innerJoin(runs, eq(runs.id, tasks.runId))
            .innerJoin(repos, eq(repos.id, runs.repositoryId)).where(eq(repos.workspaceId, actor.workspaceId)))))
        .returning({ id: links.id }));
      if (!done) return yield* new Conflict({ reason: "Follow-up is not open in this repository." });
      closed.push(done.id);
    } else if (question?.targetRepo) {
      if (question.targetRepo === repoIdentity || !decision.paths.length)
        return yield* invalid("Refer a documented local observation to a different repository.");
      const [created] = yield* query(db => db.insert(links).values({ sourceTaskId: id, targetRepo: question.targetRepo! })
        .onConflictDoNothing().returning({ id: links.id }));
      if (created) opened.push(created.id);
    }
  }
  return { opened, closed };
});
