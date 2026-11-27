import * as Schema from "effect/Schema";

export const DocumentType = Schema.Literals(["spec", "research"]);
export type DocumentType = typeof DocumentType.Type;

export const Status = Schema.Literals(["draft", "in_progress", "in_review", "approved", "rejected"]);
export type Status = typeof Status.Type;

export const RevisionState = Schema.Literals(["draft", "proposed", "approved", "changes_requested", "rejected"]);
export type RevisionState = typeof RevisionState.Type;

export const Part = Schema.Literals(["design", "implementation", "instructions"]);
export type Part = typeof Part.Type;

export const Decision = Schema.Literals(["approved", "changes_requested"]);
export type Decision = typeof Decision.Type;

export const Role = Schema.Literals(["admin", "member"]);
export type Role = typeof Role.Type;

/** Who is acting. Every core function takes one; `viaAgent` marks work done over MCP. */
export const Actor = Schema.Struct({
  memberId: Schema.String,
  name: Schema.String,
  role: Role,
  viaAgent: Schema.Boolean,
  clientName: Schema.NullOr(Schema.String),
});
export type Actor = typeof Actor.Type;

/** What the spec file's frontmatter may carry. Only the title is required. */
export const Frontmatter = Schema.Struct({
  title: Schema.String.check(Schema.isMinLength(1)),
  type: Schema.optional(DocumentType),
  summary: Schema.optional(Schema.String),
  template: Schema.optional(Schema.String),
  parent: Schema.optional(Schema.String),
});
export type Frontmatter = typeof Frontmatter.Type;

export const Person = Schema.Struct({ id: Schema.String, name: Schema.String });

/** One row in the dashboard and the Specs list. */
export const DocumentSummary = Schema.Struct({
  id: Schema.String,
  slug: Schema.String,
  type: DocumentType,
  title: Schema.String,
  summary: Schema.String,
  status: Status,
  owner: Person,
  parentId: Schema.NullOr(Schema.String),
  /** Titles of the ancestors, root first. */
  path: Schema.Array(Schema.String),
  changedAt: Schema.String,
  changedViaAgent: Schema.Boolean,
  /** What an agent said it is doing, for ten minutes after it said so. */
  activity: Schema.NullOr(Schema.String),
  /** True when the current member has a pending review on it. */
  waitingForMe: Schema.Boolean,
});
export type DocumentSummary = typeof DocumentSummary.Type;

export const Section = Schema.Struct({
  part: Part,
  key: Schema.String,
  title: Schema.String,
  position: Schema.Number,
  markdown: Schema.String,
});
export type Section = typeof Section.Type;

export const RevisionInfo = Schema.Struct({
  id: Schema.String,
  number: Schema.Number,
  state: RevisionState,
  author: Person,
  viaAgent: Schema.Boolean,
  clientName: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
});
export type RevisionInfo = typeof RevisionInfo.Type;

export const Review = Schema.Struct({
  reviewer: Person,
  decision: Schema.Literals(["pending", "approved", "changes_requested"]),
  reason: Schema.NullOr(Schema.String),
  decidedAt: Schema.NullOr(Schema.String),
});
export type Review = typeof Review.Type;

/** One document as the Spec page and MCP `get_document` see it, at one revision. */
export const DocumentView = Schema.Struct({
  document: DocumentSummary,
  revision: RevisionInfo,
  approvedRevisionNumber: Schema.NullOr(Schema.Number),
  sections: Schema.Array(Section),
  reviews: Schema.Array(Review),
  revisions: Schema.Array(RevisionInfo),
  source: Schema.String,
});
export type DocumentView = typeof DocumentView.Type;

export const TreeNode = Schema.Struct({
  id: Schema.String,
  slug: Schema.String,
  title: Schema.String,
  type: DocumentType,
  status: Status,
  parentId: Schema.NullOr(Schema.String),
  depth: Schema.Number,
});
export type TreeNode = typeof TreeNode.Type;

export const SearchHit = Schema.Struct({
  document: DocumentSummary,
  section: Schema.Struct({ part: Part, key: Schema.String, title: Schema.String }),
  snippet: Schema.String,
});
export type SearchHit = typeof SearchHit.Type;
