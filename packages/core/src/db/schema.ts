import { sql } from "drizzle-orm";
import { boolean, customType, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });
const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => "bytea" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** People in the workspace. `userId` links the Better Auth user once they have signed in. */
export const members = pgTable("members", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  role: text("role", { enum: ["admin", "member"] }).notNull().default("member"),
  userId: text("user_id").unique(),
  createdAt: createdAt(),
});

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    type: text("type", { enum: ["spec", "research"] }).notNull().default("spec"),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    ownerId: uuid("owner_id").notNull().references(() => members.id),
    status: text("status", { enum: ["draft", "in_progress", "in_review", "approved", "rejected"] }).notNull().default("draft"),
    template: text("template").notNull().default("feature-spec"),
    parentId: uuid("parent_id").references((): any => documents.id),
    latestRevisionId: uuid("latest_revision_id"),
    approvedRevisionId: uuid("approved_revision_id"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("documents_parent_idx").on(t.parentId)],
);

export const revisions = pgTable(
  "revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    authorId: uuid("author_id").notNull().references(() => members.id),
    viaAgent: boolean("via_agent").notNull(),
    clientName: text("client_name"),
    /** The Markdown file exactly as it was submitted. Sections are derived from it. */
    source: text("source").notNull(),
    state: text("state", { enum: ["draft", "proposed", "approved", "changes_requested", "rejected"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("revisions_document_number_idx").on(t.documentId, t.number)],
);

export const sections = pgTable(
  "sections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    revisionId: uuid("revision_id").notNull().references(() => revisions.id, { onDelete: "cascade" }),
    part: text("part", { enum: ["design", "implementation", "instructions"] }).notNull(),
    key: text("key").notNull(),
    title: text("title").notNull(),
    position: integer("position").notNull(),
    markdown: text("markdown").notNull(),
    search: tsvector("search").generatedAlwaysAs(sql`to_tsvector('english', title || ' ' || markdown)`),
  },
  (t) => [
    uniqueIndex("sections_revision_part_key_idx").on(t.revisionId, t.part, t.key),
    index("sections_search_idx").using("gin", t.search),
  ],
);

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    revisionId: uuid("revision_id").notNull().references(() => revisions.id, { onDelete: "cascade" }),
    reviewerId: uuid("reviewer_id").notNull().references(() => members.id),
    decision: text("decision", { enum: ["pending", "approved", "changes_requested"] }).notNull().default("pending"),
    reason: text("reason"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("reviews_revision_reviewer_idx").on(t.revisionId, t.reviewerId)],
);

/** Audit trail, the "last change" column, and agent progress notes. */
export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").notNull().references(() => members.id),
    viaAgent: boolean("via_agent").notNull(),
    kind: text("kind").notNull(),
    detail: text("detail"),
    createdAt: createdAt(),
  },
  (t) => [index("events_document_created_idx").on(t.documentId, t.createdAt)],
);

/** Images and other files a spec embeds, such as screenshots. Kept in Postgres for now; object storage later. */
export const files = pgTable("files", {
  id: uuid("id").primaryKey().defaultRandom(),
  filename: text("filename").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  bytes: bytea("bytes").notNull(),
  uploadedBy: uuid("uploaded_by").notNull().references(() => members.id),
  viaAgent: boolean("via_agent").notNull(),
  createdAt: createdAt(),
});
