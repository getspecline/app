import { randomUUID } from "node:crypto";
import { type Actor, Conflict, InvalidInput, type KnowledgeItem, type KnowledgeLifecycle, KnowledgeContent, type KnowledgeWrite, NotAllowed, NotFound } from "@specline/contract";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { query, schema, transaction } from "./db/index.ts";
import { loadDiscoveryChecks } from "./discovery-checks.ts";
import { checkedSources, confirmDrift, driftWarnings } from "./drift.ts";
import { checkDirectWrite } from "./discovery-policy.ts";
import { relationshipWarnings, snapshotRelationships } from "./knowledge-graph.ts";
import { contentHash, lockEntry, scope } from "./snapshots.ts";

const { entries, snapshots, members, verifications } = schema;
const decode = Schema.decodeUnknownSync(KnowledgeContent);
const invalid = (reason: string) => new InvalidInput({ reason });

export const listKnowledge = (actor: Actor) =>
  query((db) =>
    db
      .select({
        slug: entries.slug,
        parentSlug: entries.parentSlug,
        relatedSlugs: entries.relatedSlugs,
        topics: sql<string[]>`jsonb_path_query_array(${snapshots.content}, '$.blocks[*].title')`,
        number: entries.number,
        latest: entries.latest,
        updatedAt: snapshots.createdAt,
        title: sql<string>`${snapshots.content}->>'title'`,
        lifecycle: sql<KnowledgeLifecycle>`coalesce(${snapshots.content}->>'lifecycle', 'active')`,
        kind: sql<KnowledgeContent["kind"]>`${snapshots.content}->>'kind'`,
      })
      .from(entries)
      .innerJoin(snapshots, and(eq(entries.id, snapshots.entryId), eq(entries.latest, snapshots.revision)))
      .where(scope(actor.workspaceId, "knowledge"))
      .orderBy(entries.number)
      .then(rows => rows.map(row => ({ ...row, updatedAt: row.updatedAt.toISOString() }))),
  );

export const getKnowledge = (actor: Actor, slug: string) =>
  transaction(
    Effect.gen(function* () {
      const [entry] = yield* query((db) =>
        db
          .select()
          .from(entries)
          .where(and(scope(actor.workspaceId, "knowledge"), eq(entries.slug, slug)))
          .for("share"),
      );
      if (!entry) return yield* new NotFound({ what: "knowledge", id: slug });
      const rows = yield* query((db) =>
        db
          .select({
            revision: snapshots.revision,
            at: snapshots.createdAt,
            by: members.name,
            agent: snapshots.agent,
            content: snapshots.content,
          })
          .from(snapshots)
          .innerJoin(members, eq(members.id, snapshots.author))
          .where(eq(snapshots.entryId, entry.id))
          .orderBy(desc(snapshots.revision)),
      );
      const verified = yield* query((db) =>
        db
          .select({ memberId: verifications.memberId, blockId: verifications.blockId, name: members.name, revision: verifications.revision })
          .from(verifications)
          .innerJoin(members, eq(members.id, verifications.memberId))
          .where(eq(verifications.entryId, entry.id)),
      );
      return {
        entryId: entry.id,
        checks: checkedSources(entry.id, (rows[0]!.content as KnowledgeContent).blocks, yield* loadDiscoveryChecks(actor.workspaceId, [entry.id])),
        warnings: (yield* driftWarnings(actor, [slug])).get(slug) ?? [],
        slug,
        number: entry.number,
        latest: entry.latest,
        parentSlug: entry.parentSlug,
        relatedSlugs: entry.relatedSlugs,
        verified: verified.map(({ memberId, ...v }) => ({ ...v, mine: memberId === actor.memberId })),
        revisions: rows.map((r) => ({
          revision: r.revision,
          at: r.at.toISOString(),
          by: r.agent ?? r.by,
          content: decode(r.content),
        })),
      };
    }),
  );

const current = (id: string, revision: number) =>
  query(async (db) => {
    const [row] = await db
      .select()
      .from(snapshots)
      .where(and(eq(snapshots.entryId, id), eq(snapshots.revision, revision)));
    return row ? decode(row.content) : undefined;
  });

// All hierarchy changes take this lock before locking individual entries. This
// also serializes concurrent creates with different slugs for the same topic.
const lockTree = (actor: Actor) =>
  query(db => db.select({ id: schema.workspaces.id }).from(schema.workspaces)
    .where(eq(schema.workspaces.id, actor.workspaceId)).for("update"));

const topicKey = (title: string) => title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function validatePlacement(items: readonly KnowledgeItem[], slug: string, title: string, parent: string | null) {
  const bySlug = new Map(items.map(item => [item.slug, item]));
  const seen = new Set([slug]);
  for (let cursor = parent; cursor; ) {
    if (seen.has(cursor)) return invalid("An entry cannot contain itself or an ancestor.");
    seen.add(cursor);
    const node = bySlug.get(cursor);
    if (!node) return invalid("Unknown parent. Reload list_knowledge before choosing a location.");
    cursor = node.parentSlug;
  }
  const key = topicKey(title);
  const match = items.find(item => item.slug !== slug && item.parentSlug === parent && topicKey(item.title) === key);
  if (match) return new Conflict({ reason: "This topic already exists. Read get_knowledge for " + match.slug + " before writing." });
}

export const moveKnowledge = (actor: Actor, slug: string, parentSlug: string | null, expectedParentSlug: string | null) =>
  transaction(Effect.gen(function* () {
    yield* lockTree(actor);
    const items = yield* listKnowledge(actor);
    const item = items.find(row => row.slug === slug);
    if (!item) return yield* new NotFound({ what: "knowledge", id: slug });
    if (item.parentSlug !== expectedParentSlug) return yield* new Conflict({ reason: "Entry moved. Reload the tree." });
    const issue = validatePlacement(items, slug, item.title, parentSlug);
    if (issue) return yield* issue;
    yield* query(db => db.update(entries).set({ parentSlug })
      .where(and(scope(actor.workspaceId, "knowledge"), eq(entries.slug, slug))));
    return { slug, parentSlug };
  }));

export const writeKnowledge = (actor: Actor, input: KnowledgeWrite, options?: { discovery: true; lifecycle?: KnowledgeLifecycle }) =>
  transaction(
    Effect.gen(function* () {
      const { slug, expectedRevision, title, kind } = input;
      if (!title.trim() || JSON.stringify(input).length > 250000)
        return yield* invalid("Give a title and keep the entry below 250,000 characters.");
      // Serialize policy checks with repository setup before resolving any slug.
      yield* lockTree(actor);
      if (!options?.discovery) yield* checkDirectWrite(actor);
      const entry = yield* lockEntry(actor.workspaceId, "knowledge", slug, expectedRevision, expectedRevision === 0);
      const prior = yield* current(entry.id, entry.latest);
      const parentSlug = input.parentSlug === undefined ? entry.parentSlug : input.parentSlug;
      if (prior && parentSlug !== entry.parentSlug)
        return yield* new Conflict({ reason: "Preserve the existing parent. Reload list_knowledge and omit parentSlug on updates." });
      const relatedSlugs = input.relatedSlugs ? [...new Set(input.relatedSlugs)] : entry.relatedSlugs;
      if (!prior || prior.title !== title || input.relatedSlugs !== undefined) {
        const items = yield* listKnowledge(actor);
        const issue = validatePlacement(items, slug, title, parentSlug);
        if (issue) return yield* issue;
        const known = new Set(items.map(item => item.slug));
        if (relatedSlugs.some(link => link === slug || !known.has(link)))
          return yield* invalid("Related entries must be other existing topics in this workspace.");
      }
      if (!prior || input.relatedSlugs !== undefined)
        yield* query(db => db.update(entries).set({ parentSlug, relatedSlugs }).where(eq(entries.id, entry.id)));
      const ids = new Set<string>();
      const blocks: KnowledgeContent["blocks"][number][] = [];
      for (const b of input.blocks) {
        if (!b.title.trim() || !b.content.trim()) return yield* invalid("Each block needs a title and Markdown.");
        // Only a stored Discovery proposal may supply its server-assigned IDs for new blocks.
        const assigned = options?.discovery && b.id && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(b.id);
        if (b.id && (ids.has(b.id) || (!assigned && !prior?.blocks.some((p) => p.id === b.id))))
          return yield* invalid("Reuse each existing block ID once. Omit IDs for new blocks.");
        if (b.evidence === "direct" && !b.sources.length) return yield* invalid("Direct evidence requires a source.");
        for (const s of b.sources) {
          if (
            !s.repository.trim() ||
            !s.path.trim() ||
            s.path.includes("\\") ||
            s.path.split("/").some((part) => !part || part === ".." || part === ".") ||
            s.path.includes(":") ||
            !/^([a-f0-9]{7,64})$/i.test(s.commit)
          )
            return yield* invalid("Use a repository-relative path and a commit SHA.");
        }
        const id = b.id ?? randomUUID();
        ids.add(id);
        blocks.push({ ...b, id });
      }
      const relationships = yield* snapshotRelationships(actor.workspaceId, entry.id, blocks, prior?.relationships, input.relationships);
      const lifecycle = options?.lifecycle ?? prior?.lifecycle ?? "active";
      const content: KnowledgeContent = {
        schemaVersion: 1, title, kind, blocks,
        ...(relationships ? { relationships } : {}),
        ...(lifecycle === "active" ? {} : { lifecycle }),
      };
      const unchanged = prior && contentHash(prior) === contentHash(content);
      const revision = unchanged ? entry.latest : entry.latest + 1;
      if (!unchanged) {
        const changed = prior?.blocks
          .filter((b) => !blocks.some((v) => v.id === b.id && contentHash(v) === contentHash(b)))
          .map((b) => b.id);
        if (changed?.length)
          yield* query((db) =>
            db.delete(verifications).where(and(eq(verifications.entryId, entry.id), inArray(verifications.blockId, changed))),
          );
        yield* query((db) =>
          db.insert(snapshots).values({ entryId: entry.id, revision, content, author: actor.memberId, agent: actor.clientName }),
        );
        yield* query((db) => db.update(entries).set({ latest: revision }).where(eq(entries.id, entry.id)));
      }
      return { entryId: entry.id, slug, number: entry.number, revision, parentSlug, relatedSlugs, content,
        relationshipWarnings: relationshipWarnings(blocks, relationships) };
    }),
  );

export const verifyKnowledge = (actor: Actor, slug: string, revision: number, blockId: string, verified = true) =>
  transaction(
    Effect.gen(function* () {
      if (actor.viaAgent) return yield* new NotAllowed({ reason: "Only people verify knowledge." });
      if (revision < 1) return yield* invalid("Choose a saved revision.");
      const entry = yield* lockEntry(actor.workspaceId, "knowledge", slug, revision);
      const block = (yield* current(entry.id, revision))?.blocks.find((b) => b.id === blockId);
      if (!block) return yield* new NotFound({ what: "block", id: blockId });
      if (!verified) {
        const removed = yield* query((db) =>
          db.delete(verifications).where(and(
            eq(verifications.entryId, entry.id),
            eq(verifications.blockId, blockId),
            eq(verifications.memberId, actor.memberId),
          )).returning({ blockId: verifications.blockId }),
        );
        if (!removed.length) return yield* new NotAllowed({ reason: "You can only remove your own verification." });
        return { blockId };
      }
      yield* query((db) =>
        db
          .insert(verifications)
          .values({ entryId: entry.id, blockId, revision, memberId: actor.memberId, hash: contentHash(block) })
          .onConflictDoNothing(),
      );
      yield* confirmDrift(actor, entry.id, blockId, revision);
      return { blockId };
    }),
  );
