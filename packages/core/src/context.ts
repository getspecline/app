import { type Actor, InvalidInput, type KnowledgeContent } from "@specline/contract";
import { and, eq, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { query, schema } from "./db/index.ts";
import { loadDiscoveryChecks } from "./discovery-checks.ts";
import { checkedSources, driftWarnings } from "./drift.ts";
import { getKnowledge } from "./knowledge.ts";
import { scope } from "./snapshots.ts";

const { entries, snapshots } = schema;
type Passage = { heading: string; content: string; topics: string };
type Scorer = (text: string, passages: Passage[]) => Promise<number[] | null>;

// Score the same immutable set of passages even if a writer publishes during inference.
const fullText = (text: string, passages: Passage[]) =>
  query(async db => {
    const rows = await db.execute<{ score: number }>(sql`
      with terms as (
        select to_tsquery('english', nullif(string_agg(quote_literal(t), ' | '), '')) q
        from unnest(tsvector_to_array(to_tsvector('english', ${text}))) t
      )
      select coalesce(ts_rank(setweight(to_tsvector('english', item->>'heading'), 'A') ||
        to_tsvector('english', item->>'content'), q), 0) as score
      from jsonb_array_elements(${JSON.stringify(passages)}::jsonb) with ordinality p(item, n), terms
      order by n`);
    return rows.rows.map(row => Number(row.score));
  });

export const searchContext = (actor: Actor, text: string, limit: number, score?: Scorer, includeRemoved = false) =>
  Effect.gen(function* () {
    const rows = yield* query(db => db.select({
      entryId: entries.id, slug: entries.slug, parent: entries.parentSlug, number: entries.number, revision: entries.latest,
      content: sql<KnowledgeContent>`${snapshots.content}`,
    }).from(entries)
      .innerJoin(snapshots, and(eq(entries.id, snapshots.entryId), eq(entries.latest, snapshots.revision)))
      .where(scope(actor.workspaceId, "knowledge")).orderBy(entries.number));
    const tree = new Map(rows.map(row => [row.slug, row]));
    const needle = text.trim().toLowerCase();
    const candidates = rows.flatMap(row => {
      if (!includeRemoved && row.content.lifecycle === "removed") return [];
      const key = "KN-" + String(row.number).padStart(3, "0");
      const path = [row.content.title];
      const seen = new Set([row.slug]);
      let parent = row.parent;
      while (parent && !seen.has(parent)) {
        seen.add(parent);
        const ancestor = tree.get(parent);
        if (!ancestor) break;
        if (includeRemoved || ancestor.content.lifecycle !== "removed") path.unshift(ancestor.content.title);
        parent = ancestor.parent;
      }
      const topics = row.content.blocks.map(b => b.title);
      const outline = topics.join(" | ");
      return row.content.blocks.map((block, index) => ({
        row, key, path, topics, block, blockNumber: index + 1,
        exact: needle === row.slug || needle === key.toLowerCase(),
        passage: { heading: [...path, block.title].join(" / "), content: block.content, topics: outline },
      }));
    });
    const exact = candidates.filter(c => c.exact);
    const matches = exact.length ? exact : candidates;
    const passages = matches.map(c => c.passage);
    const semantic = !exact.length && score && passages.length
      ? yield* Effect.promise(() => score(text.trim(), passages)) : null;
    const scores = exact.length ? exact.map(() => 1) : semantic ?? (yield* fullText(text, passages));
    const ranked = matches.map((item, i) => ({ ...item, score: scores[i]! }))
      .filter(c => semantic || c.score > 0).sort((a, b) => b.score - a.score);
    const seen = new Set<string>();
    const results = [];
    for (const { row, key, path, topics, block, blockNumber } of ranked) {
      if (seen.has(row.slug)) continue;
      seen.add(row.slug);
      if (results.length === limit) break;
      results.push({
        key, entryId: row.entryId, lifecycle: row.content.lifecycle ?? "active", slug: row.slug, revision: row.revision, path, kind: row.content.kind,
        topics: topics.slice(0, 12), topicCount: topics.length,
        blockId: block.id, blockNumber, heading: block.title, evidence: block.evidence,
        preview: block.content.slice(0, 480), truncated: block.content.length > 480,
      });
    }
    const warnings = yield* driftWarnings(actor, results.map(r => r.slug));
    const checks = yield* loadDiscoveryChecks(actor.workspaceId, results.map(r => r.entryId));
    return {
      mode: exact.length ? "exact" : semantic ? "semantic" : "fulltext",
      results: results.map(r => {
        const active = (warnings.get(r.slug) ?? []).filter(w => w.changedRevision <= r.revision);
        const block = tree.get(r.slug)!.content.blocks[r.blockNumber - 1]!;
        const checked = checkedSources(r.entryId, [block], checks);
        return { ...r, warningCount: active.length, warnings: active.slice(0, 3),
          checkCount: checked.length, checks: checked.slice(0, 3) };
      }),
      hasMore: seen.size > limit,
    };
  });

export const readContext = (actor: Actor, slug: string, revision: number, blockId?: string, offset = 0) =>
  Effect.gen(function* () {
    const entry = yield* getKnowledge(actor, slug);
    if (revision !== entry.latest) return yield* new InvalidInput({ reason: "Knowledge changed. Repeat search_context." });
    const { title, blocks, lifecycle = "active" } = entry.revisions[0]!.content;
    const start = blockId ? blocks.findIndex(b => b.id === blockId) : offset;
    if (start < 0 || start >= blocks.length) return yield* new InvalidInput({ reason: "Unknown block or offset." });
    const page = [];
    let size = 0;
    for (const block of blocks.slice(start)) {
      const warnings = entry.warnings.filter(w => w.blockId === block.id);
      const checks = entry.checks.filter(c => c.blockId === block.id);
      const length = JSON.stringify({ ...block, warnings, checks }).length;
      if (page.length && size + length > 24000) break;
      page.push({ ...block, warnings, checks, verified: entry.verified.find(v => v.blockId === block.id) ?? null });
      size += length;
      if (blockId) break;
    }
    const next = start + page.length;
    return { entryId: entry.entryId, lifecycle, slug, revision, title, relatedSlugs: entry.relatedSlugs, blocks: page,
      nextOffset: !blockId && next < blocks.length ? next : null };
  });
