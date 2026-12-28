// Local, read-only regression check. Keep workspace data and the labeled TSV outside the repository.
import { readFile } from "node:fs/promises";
import { searchContext } from "@specline/core";
import { Db, fromPool } from "@specline/core/db";
import * as Effect from "effect/Effect";
import { Pool } from "pg";
import { semanticScores } from "./context-model.ts";

const [, , workspace, input] = process.argv;
if (!workspace || !input || !process.env.DATABASE_URL) throw new Error("Provide DATABASE_URL, workspace slug and TSV path");
const rows = (await readFile(input, "utf8")).trim().split(/\r?\n/).map(line => {
  const match = /^(\d+)\.(\d+)\ten\t(.+)$/.exec(line);
  if (!match) throw new Error("Expected entryNumber.blockNumber, en, question separated by tabs");
  return { number: Number(match[1]), block: Number(match[2]), question: match[3]! };
});

const pool = new Pool({ connectionString: process.env.DATABASE_URL, options: "-c default_transaction_read_only=on" });
try {
  const { rows: [member] } = await pool.query(`
    select m.workspace_id as "workspaceId", m.id as "memberId", m.name, m.role
    from members m join workspaces w on w.id=m.workspace_id
    where w.slug=$1 and m.removed_at is null limit 1`, [workspace]);
  if (!member) throw new Error("Unknown workspace or missing member");
  const db = fromPool(pool);
  const hits = [1, 3, 5].map(k => ({ k, entries: 0, blocks: 0 }));
  const times = [];
  for (const { number, block, question } of rows) {
    const start = performance.now();
    const response = await Effect.runPromise(Effect.provideService(
      searchContext({ ...member, viaAgent: false, clientName: null }, question, 5, semanticScores), Db, db));
    times.push(performance.now() - start);
    if (response.mode !== "semantic") throw new Error("Expected semantic search. Check the model installation and query.");
    for (const stat of hits) {
      const match = response.results.slice(0, stat.k).find(r => r.key === "KN-" + String(number).padStart(3, "0"));
      if (!match) continue;
      stat.entries++;
      if (match.blockNumber === block) stat.blocks++;
    }
  }
  const firstMs = times.shift();
  times.sort((a, b) => a - b);
  console.log({ count: rows.length, hits, firstMs, medianMs: times[Math.floor(times.length / 2)],
    p95Ms: times[Math.ceil(times.length * 0.95) - 1] });
} finally {
  await pool.end();
}
