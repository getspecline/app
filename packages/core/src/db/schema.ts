import { sql } from "drizzle-orm";
import { boolean, check, customType, date, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { oauthClient, user } from "./auth-schema.ts";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });
const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => "bytea" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** A company's or team's own space: its people, documents and files. The slug is its address and never changes. */
export const workspaces = pgTable("workspaces", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

/**
 * A person in a workspace. One account can be a member of several workspaces, with one row in each.
 * `userId` links the Better Auth user once they have signed in with this email.
 */
export const members = pgTable(
  "members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id),
    email: text("email").notNull(),
    name: text("name").notNull(),
    role: text("role", { enum: ["admin", "member"] }).notNull().default("member"),
    userId: text("user_id"),
    createdAt: createdAt(),
    /** Set when an admin removes them. The row stays so their past work keeps a name. */
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("members_workspace_email_idx").on(t.workspaceId, t.email),
    uniqueIndex("members_workspace_user_idx").on(t.workspaceId, t.userId),
    index("members_user_idx").on(t.userId),
  ],
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id),
    slug: text("slug").notNull(),
    type: text("type", { enum: ["spec", "research"] }).notNull().default("spec"),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    ownerId: uuid("owner_id").notNull().references(() => members.id),
    /** `writing` while an agent writes a spec that has no revision yet. */
    status: text("status", { enum: ["writing", "draft", "in_progress", "in_review", "approved", "rejected"] }).notNull().default("draft"),
    template: text("template").notNull().default("feature-spec"),
    parentId: uuid("parent_id").references((): any => documents.id),
    latestRevisionId: uuid("latest_revision_id"),
    approvedRevisionId: uuid("approved_revision_id"),
    /** People's labels for finding and grouping documents, as typed. */
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    /** When a decision is needed by. */
    dueDate: date("due_date", { mode: "string" }),
    priority: text("priority", { enum: ["low", "medium", "high", "urgent"] }),
    /** Who works on it. */
    assigneeId: uuid("assignee_id").references(() => members.id),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("documents_parent_idx").on(t.parentId), uniqueIndex("documents_workspace_slug_idx").on(t.workspaceId, t.slug)],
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
    part: text("part", { enum: ["design", "implementation"] }).notNull(),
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

/**
 * The people a document goes to for review. Asking for a review with no one named asks them, and a
 * revision is approved once every reviewer asked on it has approved.
 */
export const documentReviewers = pgTable(
  "document_reviewers",
  {
    documentId: uuid("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
    memberId: uuid("member_id").notNull().references(() => members.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.documentId, t.memberId] })],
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
    /** For an agent's progress and the passes of a writing session: the step it was in and the tab it was on. */
    step: text("step"),
    sectionKey: text("section_key"),
    createdAt: createdAt(),
  },
  (t) => [index("events_document_created_idx").on(t.documentId, t.createdAt)],
);

/** One tab of a writing session's outline: what the agent plans to write, and whether it was taken out again. */
export interface OutlineItem {
  part: "design" | "implementation";
  key: string;
  title: string;
  intent: string;
  removed?: boolean;
}

/**
 * An agent writing a spec tab by tab. At most one per document. Finishing it turns the latest pass of
 * each tab into a revision; finishing or discarding deletes it.
 */
export const writingSessions = pgTable("writing_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  documentId: uuid("document_id").notNull().unique().references(() => documents.id, { onDelete: "cascade" }),
  /** The person the agent works for, and the agent's connection. */
  memberId: uuid("member_id").notNull().references(() => members.id),
  clientName: text("client_name"),
  /** Title, summary, type and parent the revision will carry. */
  frontmatter: jsonb("frontmatter").$type<{ title: string; summary?: string; type?: "spec" | "research"; parent?: string }>().notNull(),
  outline: jsonb("outline").$type<OutlineItem[]>().notNull().default([]),
  /** The outline before the last change to it, to mark added, moved and removed tabs. */
  previousOutline: jsonb("previous_outline").$type<OutlineItem[]>(),
  step: text("step", { enum: ["researching", "outlining", "writing", "revising", "checking", "waiting"] }).notNull().default("outlining"),
  sectionKey: text("section_key"),
  note: text("note").notNull().default(""),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  /** The agent's last call; 30 minutes without one makes the session stalled. */
  activeAt: timestamp("active_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Every send of a tab in a writing session. The highest number is the tab's text; the one before is what its marks compare with. */
export const writingPasses = pgTable(
  "writing_passes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id").notNull().references(() => writingSessions.id, { onDelete: "cascade" }),
    part: text("part", { enum: ["design", "implementation"] }).notNull(),
    key: text("key").notNull(),
    number: integer("number").notNull(),
    markdown: text("markdown").notNull(),
    /** Blocks added, changed and removed against the pass before. */
    summary: jsonb("summary").$type<{ added: number; changed: number; removed: number }>().notNull(),
    writtenAt: timestamp("written_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("writing_passes_session_tab_number_idx").on(t.sessionId, t.part, t.key, t.number)],
);

/**
 * Images and other files a spec embeds, such as screenshots. The bytes live in `bytes`, or, when the
 * install has an object storage bucket, in the object `storage_key` names: exactly one of the two.
 */
export const files = pgTable(
  "files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id),
    filename: text("filename").notNull(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    bytes: bytea("bytes"),
    storageKey: text("storage_key"),
    uploadedBy: uuid("uploaded_by").notNull().references(() => members.id),
    viaAgent: boolean("via_agent").notNull(),
    createdAt: createdAt(),
  },
  (t) => [check("files_bytes_xor_storage_key", sql`(${t.bytes} is null) <> (${t.storageKey} is null)`)],
);

/**
 * A comment thread, anchored to a section (part + key) of the revision it was written on, and
 * optionally to quoted text in it. Threads follow the document across revisions. A general thread
 * has no part or section: it is about the document as a whole, and comes from a review's note or
 * from the reason given when rejecting.
 */
export const commentThreads = pgTable(
  "comment_threads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
    revisionId: uuid("revision_id").notNull().references(() => revisions.id, { onDelete: "cascade" }),
    part: text("part", { enum: ["design", "implementation"] }),
    sectionKey: text("section_key"),
    /** The review whose "request changes" note started this general thread. */
    reviewId: uuid("review_id").references(() => reviews.id, { onDelete: "set null" }),
    quote: text("quote"),
    quotePrefix: text("quote_prefix"),
    quoteSuffix: text("quote_suffix"),
    authorId: uuid("author_id").notNull().references(() => members.id),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: uuid("resolved_by").references(() => members.id),
    createdAt: createdAt(),
  },
  (t) => [index("comment_threads_document_idx").on(t.documentId)],
);

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: uuid("thread_id").notNull().references(() => commentThreads.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").notNull().references(() => members.id),
    viaAgent: boolean("via_agent").notNull(),
    clientName: text("client_name"),
    body: text("body").notNull(),
    /** Only a thread's first comment is kept when deleted, and only while it has replies. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("comments_thread_created_idx").on(t.threadId, t.createdAt)],
);

export const commentReactions = pgTable(
  "comment_reactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    commentId: uuid("comment_id").notNull().references(() => comments.id, { onDelete: "cascade" }),
    memberId: uuid("member_id").notNull().references(() => members.id),
    emoji: text("emoji").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("comment_reactions_comment_member_emoji_idx").on(t.commentId, t.memberId, t.emoji)],
);

/**
 * The name a member gave an agent they connected, e.g. "Claude Code on my laptop". Without one the
 * agent shows its OAuth client name. Attribution on past work keeps the client name it was stored with.
 */
export const agentNames = pgTable(
  "agent_names",
  {
    memberId: uuid("member_id").notNull().references(() => members.id),
    clientId: text("client_id").notNull().references(() => oauthClient.clientId, { onDelete: "cascade" }),
    name: text("name").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.clientId] })],
);

/** When a member's agent last made an authenticated MCP call. Written at most once a minute per agent. */
export const agentUsage = pgTable(
  "agent_usage",
  {
    memberId: uuid("member_id").notNull().references(() => members.id),
    clientId: text("client_id").notNull().references(() => oauthClient.clientId, { onDelete: "cascade" }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.clientId] })],
);

/**
 * Which workspaces an agent connection works in, as the person chose when they allowed the client.
 * OAuth consent is per account and client; this says which of the account's workspaces it covers:
 * every one, including those the account joins later, or only those listed in `agentWorkspaces`.
 */
export const agentAccess = pgTable(
  "agent_access",
  {
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull().references(() => oauthClient.clientId, { onDelete: "cascade" }),
    allWorkspaces: boolean("all_workspaces").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.clientId] })],
);

/**
 * The workspaces a connection that does not cover all of them works in: one row per member row the
 * person chose. Ignored while its `agentAccess` covers every workspace.
 */
export const agentWorkspaces = pgTable(
  "agent_workspaces",
  {
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull().references(() => oauthClient.clientId, { onDelete: "cascade" }),
    memberId: uuid("member_id").notNull().references(() => members.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.clientId, t.memberId] }), index("agent_workspaces_member_idx").on(t.memberId)],
);

/**
 * Tells a member something needs them: a review, a decision on their spec, a comment, a reply, a
 * mention or a resolved thread. Written in the same transaction as the action. Never for one's own actions,
 * except when one's own agent mentions one.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipientId: uuid("recipient_id").notNull().references(() => members.id),
    kind: text("kind", { enum: ["review_requested", "approved", "changes_requested", "rejected", "reopened", "thread_started", "replied", "mentioned", "resolved"] }).notNull(),
    documentId: uuid("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
    threadId: uuid("thread_id").references(() => commentThreads.id, { onDelete: "set null" }),
    commentId: uuid("comment_id").references(() => comments.id, { onDelete: "set null" }),
    /** The person who acted, and the agent when one acted for them. */
    actorId: uuid("actor_id").notNull().references(() => members.id),
    viaAgent: boolean("via_agent").notNull(),
    clientName: text("client_name"),
    createdAt: createdAt(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (t) => [index("notifications_recipient_created_idx").on(t.recipientId, t.createdAt)],
);

/** What people wrote to improve specline, from the account menu. Admins read it in Settings. */
export const feedback = pgTable(
  "feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id),
    authorId: uuid("author_id").notNull().references(() => members.id),
    kind: text("kind", { enum: ["idea", "problem", "other"] }).notNull(),
    body: text("body").notNull(),
    page: text("page"),
    createdAt: createdAt(),
  },
  (t) => [index("feedback_workspace_idx").on(t.workspaceId, t.createdAt)],
);

// A stable address and immutable snapshots, independent of the spec approval lifecycle.
export const entries = pgTable("entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id),
  kind: text("kind").notNull(),
  number: integer("number").notNull(),
  slug: text("slug").notNull(),
  latest: integer("latest").notNull(),
  parentSlug: text("parent_slug"),
  relatedSlugs: text("related_slugs").array().notNull().default(sql`ARRAY[]::text[]`),
}, t => [
  uniqueIndex("entry_slug").on(t.workspaceId,t.kind,t.slug),
  uniqueIndex("entry_number").on(t.workspaceId,t.kind,t.number),
]);

export const snapshots = pgTable("snapshots", {
  entryId: uuid("entry_id").notNull().references(() => entries.id),
  revision: integer("revision").notNull(),
  content: jsonb("content").notNull(),
  author: uuid("author").notNull().references(() => members.id),
  agent: text("agent"),
  createdAt: createdAt(),
}, t => [primaryKey({columns:[t.entryId,t.revision]})]);

export const verifications = pgTable("verifications", {
  entryId: uuid("entry_id").notNull().references(() => entries.id),
  blockId: uuid("block_id").notNull(),
  memberId: uuid("member_id").notNull().references(() => members.id),
  hash: text("hash").notNull(),
  revision: integer("revision").notNull(),
  createdAt: createdAt(),
}, t => [primaryKey({columns:[t.entryId,t.blockId]})]);

// Discovery is working data. A preview never updates entries, snapshots or verifications.
export const discoveryRepositories = pgTable("discovery_repositories", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id),
  identity: text("identity").notNull(),
  integrationBranch: text("integration_branch"),
  generation: integer("generation").notNull().default(0),
  checkpoint: text("checkpoint"),
}, t => [uniqueIndex("discovery_repo_identity").on(t.workspaceId, t.identity)]);

export const discoveryRuns = pgTable("discovery_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  repositoryId: uuid("repository_id").notNull().references(() => discoveryRepositories.id),
  authorId: uuid("author_id").notNull().references(() => members.id),
  requestId: text("request_id").notNull(),
  requestHash: text("request_hash").notNull(),
  config: jsonb("config").notNull(),
  baseline: jsonb("baseline").notNull(),
  status: text("status").notNull().default("collecting"),
  pausedFrom: text("paused_from"),
  receipts: jsonb("receipts").notNull().default({}),
  manifest: jsonb("manifest"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  uniqueIndex("discovery_start_key").on(t.authorId, t.requestId),
  index("discovery_by_repo").on(t.repositoryId, t.createdAt),
]);

export const discoveryChanges = pgTable("discovery_changes", {
  runId: uuid("run_id").notNull().references(() => discoveryRuns.id),
  batchNo: integer("batch_no").notNull(),
  items: jsonb("items").notNull(),
}, t => [primaryKey({ columns: [t.runId, t.batchNo] })]);

export const discoveryTasks = pgTable("discovery_tasks", {
  id: uuid("id").defaultRandom().primaryKey(),
  runId: uuid("run_id").notNull().references(() => discoveryRuns.id),
  taskKey: text("task_key").notNull(),
  status: text("status").notNull().default("open"),
  finding: jsonb("finding").notNull(),
}, t => [
  uniqueIndex("discovery_task_key").on(t.runId, t.taskKey),
  index("discovery_task_state").on(t.runId, t.status),
]);

export const discoveryProposals = pgTable("discovery_proposals", {
  id: uuid("id").defaultRandom().primaryKey(),
  runId: uuid("run_id").notNull().references(() => discoveryRuns.id),
  documentKey: text("document_key").notNull(),
  entryId: uuid("entry_id"),
  baseRevision: integer("base_revision"),
  proposed: jsonb("proposed").notNull(),
  discarded: boolean("discarded").notNull().default(false),
  appliedRevision: integer("applied_revision"),
  appliedAt: timestamp("applied_at", { withTimezone: true }),
}, t => [
  foreignKey({ columns: [t.entryId, t.baseRevision], foreignColumns: [snapshots.entryId, snapshots.revision] }),
  check("proposal_base", sql`(${t.entryId} is null) = (${t.baseRevision} is null)`),
  uniqueIndex("active_discovery_proposal").on(t.runId, t.documentKey).where(sql`not ${t.discarded}`),
]);

// Previous human attestations superseded by Discovery. The verified and changed
// snapshots are immutable. The review state is changed only by a human action.
export const verificationHistory = pgTable("verification_history", {
  id: uuid("id").defaultRandom().primaryKey(),
  entryId: uuid("entry_id").notNull(),
  blockId: uuid("block_id").notNull(),
  verifierId: uuid("verifier_id").notNull().references(() => members.id),
  verifiedAt: timestamp("verified_at", { withTimezone: true }).notNull(),
  verifiedRevision: integer("verified_revision").notNull(),
  verifiedHash: text("verified_hash").notNull(),
  changedRevision: integer("changed_revision").notNull(),
  proposalId: uuid("proposal_id").notNull().references(() => discoveryProposals.id),
  taskId: uuid("task_id").notNull().references(() => discoveryTasks.id),
  status: text("status").notNull(),
  reviewerId: uuid("reviewer_id").references(() => members.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: createdAt(),
}, t => [
  foreignKey({ columns: [t.entryId, t.verifiedRevision], foreignColumns: [snapshots.entryId, snapshots.revision] }),
  foreignKey({ columns: [t.entryId, t.changedRevision], foreignColumns: [snapshots.entryId, snapshots.revision] }),
  uniqueIndex("verification_history_change").on(t.entryId, t.blockId, t.changedRevision),
  check("verification_history_status", sql`${t.status} in ('archived', 'changed', 'possible_regression', 'confirmed')`),
  check("verification_history_order", sql`${t.verifiedRevision} < ${t.changedRevision}`),
]);

export const discoveryChecks = pgTable("discovery_checks", {
  taskId: uuid("task_id").primaryKey().references(() => discoveryTasks.id),
  repositoryId: uuid("repository_id").notNull().references(() => discoveryRepositories.id),
  entryId: uuid("entry_id").notNull().references(() => entries.id),
  blockId: uuid("block_id").notNull(),
  blockHash: text("block_hash").notNull(),
  sha: text("sha").notNull(),
  oldPath: text("old_path"),
  path: text("path"),
  createdAt: createdAt(),
}, t => [index("discovery_check_block").on(t.repositoryId, t.entryId, t.blockId)]);

// A task pins one finding, its block (if known), the evidence and its run.
// The target repository may not have been connected yet.
export const discoveryFollowups = pgTable("discovery_followups", {
  id: uuid("id").defaultRandom().primaryKey(),
  sourceTaskId: uuid("source_task_id").notNull().references(() => discoveryTasks.id),
  targetRepo: text("target_repo").notNull(),
  closingTaskId: uuid("closing_task_id").references(() => discoveryTasks.id),
  createdAt: createdAt(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
}, t => [
  uniqueIndex("discovery_followup_source").on(t.sourceTaskId, t.targetRepo),
  index("discovery_followup_pending").on(t.targetRepo, t.createdAt).where(sql`${t.closingTaskId} is null`),
  check("discovery_followup_status", sql`(${t.closingTaskId} is null) = (${t.closedAt} is null)`),
]);
