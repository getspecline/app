import * as Schema from "effect/Schema";

export const DocumentType = Schema.Literals(["spec", "research"]);
export type DocumentType = typeof DocumentType.Type;

/** `writing`: an agent is writing a spec that has no revision yet. */
export const Status = Schema.Literals(["writing", "draft", "in_progress", "in_review", "approved", "rejected"]);
export type Status = typeof Status.Type;

export const RevisionState = Schema.Literals(["draft", "proposed", "approved", "changes_requested", "rejected"]);
export type RevisionState = typeof RevisionState.Type;

export const Part = Schema.Literals(["design", "implementation", "instructions"]);
export type Part = typeof Part.Type;

export const Decision = Schema.Literals(["approved", "changes_requested"]);
export type Decision = typeof Decision.Type;

/** Where one reviewer's review of a revision stands. */
export const ReviewDecision = Schema.Literals(["pending", "approved", "changes_requested"]);
export type ReviewDecision = typeof ReviewDecision.Type;

/** What a person can do to a document's state from the spec page. */
export const Move = Schema.Literals(["request_review", "withdraw", "reject", "reopen"]);
export type Move = typeof Move.Type;

export const Role = Schema.Literals(["admin", "member"]);
export type Role = typeof Role.Type;

export const Workspace = Schema.Struct({ id: Schema.String, slug: Schema.String, name: Schema.String });
export type Workspace = typeof Workspace.Type;

/** One of the workspaces an account is in, and who they are there. */
export const Membership = Schema.Struct({ workspace: Workspace, memberId: Schema.String, name: Schema.String, role: Role });
export type Membership = typeof Membership.Type;

/** Who is acting. Every core function takes one; `viaAgent` marks work done over MCP. */
export const Actor = Schema.Struct({
  memberId: Schema.String,
  /** The workspace the actor is acting in. Everything they read or write belongs to it. */
  workspaceId: Schema.String,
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

/** What an agent writing a spec is doing. */
export const Step = Schema.Literals(["researching", "outlining", "writing", "revising", "checking", "waiting"]);
export type Step = typeof Step.Type;

export const Person = Schema.Struct({ id: Schema.String, name: Schema.String });

/** One row in the dashboard and the Specs list. */
export const Priority = Schema.Literals(["low", "medium", "high", "urgent"]);
export type Priority = typeof Priority.Type;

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
  /** An agent writing it tab by tab right now: one sentence on what it is doing, and whether it went quiet. */
  writing: Schema.NullOr(Schema.Struct({ note: Schema.String, stalled: Schema.Boolean, idleMinutes: Schema.Number })),
  /** True when the current member has a pending review on it. */
  waitingForMe: Schema.Boolean,
  /** Comment threads not yet resolved, across all revisions. */
  openThreads: Schema.Number,
  tags: Schema.Array(Schema.String),
  /** When a decision is needed by, as YYYY-MM-DD. */
  dueDate: Schema.NullOr(Schema.String),
  priority: Schema.NullOr(Priority),
  /** Who works on it. */
  assignee: Schema.NullOr(Person),
  /**
   * Who reviews it, by name: its assigned reviewers and anyone asked on the latest revision, each with
   * their decision on that revision (null when they have not been asked on it).
   */
  reviewers: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, decision: Schema.NullOr(ReviewDecision) })),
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
  decision: ReviewDecision,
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
  /** The state changes the current member may make now, in the order to offer them. Empty for agents and for anyone but the owner and admins. */
  moves: Schema.Array(Move),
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

// ---------- Comments ----------

/** The reactions a comment can get. A small fixed set, so they stay meaningful. */
export const REACTIONS = ["👍", "❤️", "🎉", "👀", "✅", "❓"] as const;
export const ReactionEmoji = Schema.Literals(REACTIONS);
export type ReactionEmoji = typeof ReactionEmoji.Type;

/**
 * Selected text a thread is anchored to, with about 32 characters before and after it so the
 * reader can find the same spot again. Compared as rendered text, whitespace collapsed.
 */
export const Quote = Schema.Struct({
  text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(2000)),
  prefix: Schema.String.check(Schema.isMaxLength(200)),
  suffix: Schema.String.check(Schema.isMaxLength(200)),
});
export type Quote = typeof Quote.Type;

export const Reaction = Schema.Struct({
  emoji: ReactionEmoji,
  /** Who reacted, earliest first. */
  people: Schema.Array(Person),
  /** True when the current member is among them. */
  mine: Schema.Boolean,
});
export type Reaction = typeof Reaction.Type;

export const Comment = Schema.Struct({
  id: Schema.String,
  author: Person,
  viaAgent: Schema.Boolean,
  clientName: Schema.NullOr(Schema.String),
  /** Empty when deleted. */
  body: Schema.String,
  /** The people the body mentions (as `<@id>` tokens), with their current names, in order of first appearance. Empty when deleted. */
  mentions: Schema.Array(Person),
  /** A deleted first comment of a thread that has replies; shown as "deleted". */
  deleted: Schema.Boolean,
  /** True when the current member wrote it, so they may delete it. */
  mine: Schema.Boolean,
  createdAt: Schema.String,
  reactions: Schema.Array(Reaction),
});
export type Comment = typeof Comment.Type;

export const Resolution = Schema.Struct({ by: Person, at: Schema.String });
export type Resolution = typeof Resolution.Type;

/**
 * A thread of comments anchored to a section, and optionally to a quote in it. A general thread
 * (part and section null) is about the whole document: a reviewer's note when requesting changes.
 */
export const CommentThread = Schema.Struct({
  id: Schema.String,
  documentId: Schema.String,
  /** The revision the thread was started on. */
  revisionNumber: Schema.Number,
  /** Null for a general thread. */
  part: Schema.NullOr(Part),
  /** The section's key within its part; null for a general thread. */
  section: Schema.NullOr(Schema.String),
  /** The section's title in the revision asked for, or null when that revision no longer has it (or the thread is general). */
  sectionTitle: Schema.NullOr(Schema.String),
  /** Null when the thread is about the whole section (or the whole document). */
  quote: Schema.NullOr(Quote),
  /** The section is gone, or the quote no longer occurs in it, in the revision asked for. A general thread never is. */
  outdated: Schema.Boolean,
  /** The review whose "request changes" note started this general thread, else null. */
  review: Schema.NullOr(Schema.Struct({ reviewer: Person })),
  resolved: Schema.NullOr(Resolution),
  /** True when the current member may resolve it: its author, the document owner or an admin. */
  canResolve: Schema.Boolean,
  createdAt: Schema.String,
  /** The first comment, then replies, oldest first. */
  comments: Schema.Array(Comment),
});
export type CommentThread = typeof CommentThread.Type;

// ---------- Team ----------

export const ConnectedAgent = Schema.Struct({
  /** What to show: the name its member gave it, else the OAuth client name. */
  name: Schema.String,
  /** The name the client registered with, e.g. "Claude Code". Past work is attributed with this. */
  clientName: Schema.String,
  connectedAt: Schema.String,
  /** When it last made an MCP call (to the minute); null if it never has. */
  lastUsedAt: Schema.NullOr(Schema.String),
  /** The OAuth client id; pass it to disconnectAgent or renameAgent. */
  clientId: Schema.String,
});
export type ConnectedAgent = typeof ConnectedAgent.Type;

export const TeamMember = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  email: Schema.String,
  role: Role,
  invitedAt: Schema.String,
  /** When they created their account; null until they have signed in. */
  joinedAt: Schema.NullOr(Schema.String),
  /** The agents they have connected, newest first. */
  agents: Schema.Array(ConnectedAgent),
});
export type TeamMember = typeof TeamMember.Type;

// ---------- Notifications ----------

/**
 * Why a member is told: a spec waits for their review; their spec was approved, had changes
 * requested, was rejected or was reopened; someone started a thread on their spec; someone replied
 * in a thread they took part in; someone mentioned them in a comment; someone else resolved a thread
 * they started.
 */
export const NotificationKind = Schema.Literals(["review_requested", "approved", "changes_requested", "rejected", "reopened", "thread_started", "replied", "mentioned", "resolved"]);
export type NotificationKind = typeof NotificationKind.Type;

export const Notification = Schema.Struct({
  id: Schema.String,
  kind: NotificationKind,
  document: Schema.Struct({ id: Schema.String, slug: Schema.String, title: Schema.String }),
  /** The thread to open, when there is one (a comment, a reply, a resolved thread, a reviewer's note). */
  threadId: Schema.NullOr(Schema.String),
  commentId: Schema.NullOr(Schema.String),
  /** The person who acted; with `viaAgent`, their agent did it for them. */
  actor: Person,
  viaAgent: Schema.Boolean,
  clientName: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  readAt: Schema.NullOr(Schema.String),
});
export type Notification = typeof Notification.Type;

/** The newest notifications (at most 50) and how many of all of them are unread. */
export const Inbox = Schema.Struct({ notifications: Schema.Array(Notification), unread: Schema.Number });
export type Inbox = typeof Inbox.Type;

/** What someone wrote to improve specline: an idea, a problem or anything else, with the page they were on. */
export const FeedbackKind = Schema.Literals(["idea", "problem", "other"]);
export type FeedbackKind = typeof FeedbackKind.Type;
export const Feedback = Schema.Struct({
  id: Schema.String,
  kind: FeedbackKind,
  body: Schema.String,
  /** The address they sent it from, such as "/acme/specs/payments". */
  page: Schema.NullOr(Schema.String),
  author: Person,
  createdAt: Schema.String,
});
export type Feedback = typeof Feedback.Type;

// ---------- Live writing ----------


/** One tab of the outline an agent writes to: what it plans to say in it. `removed`: written, then taken out of the outline. */
export const OutlineItem = Schema.Struct({
  part: Part,
  key: Schema.String,
  title: Schema.String,
  intent: Schema.String,
  removed: Schema.optional(Schema.Boolean),
});
export type OutlineItem = typeof OutlineItem.Type;

/** Blocks a pass added, changed and removed against what it is compared with. */
export const PassSummary = Schema.Struct({ added: Schema.Number, changed: Schema.Number, removed: Schema.Number });
export type PassSummary = typeof PassSummary.Type;

/** The latest text of one tab in a writing session, and what its marks compare it with. */
export const WritingPass = Schema.Struct({
  number: Schema.Number,
  markdown: Schema.String,
  writtenAt: Schema.String,
  summary: PassSummary,
  /** The text it was compared with: the pass before, or the tab in the live revision for pass 1 of a rewrite. */
  baseline: Schema.NullOr(Schema.String),
  /** Set when the baseline is the tab in the live revision. */
  baselineRevision: Schema.NullOr(Schema.Number),
});
export type WritingPass = typeof WritingPass.Type;

export const WritingTab = Schema.Struct({
  ...OutlineItem.fields,
  pass: Schema.NullOr(WritingPass),
  /** In a rewrite, a tab the agent has not sent: its text in the live revision, which the finished spec keeps. */
  kept: Schema.NullOr(Schema.String),
});
export type WritingTab = typeof WritingTab.Type;

export const WritingEvent = Schema.Struct({
  kind: Schema.Literals(["progress", "pass", "outline_changed"]),
  step: Schema.NullOr(Step),
  sectionKey: Schema.NullOr(Schema.String),
  detail: Schema.String,
  /** For a pass: its counts. */
  summary: Schema.NullOr(PassSummary),
  at: Schema.String,
});
export type WritingEvent = typeof WritingEvent.Type;

/** An agent writing a spec tab by tab, as the spec page watches it. */
export const WritingSession = Schema.Struct({
  documentId: Schema.String,
  /** True when the spec already has a revision and the session rewrites it. */
  rewrite: Schema.Boolean,
  /** The revision a rewrite's first passes are compared with. */
  liveRevisionNumber: Schema.NullOr(Schema.Number),
  frontmatter: Schema.Struct({ title: Schema.String, summary: Schema.optional(Schema.String), type: Schema.optional(DocumentType), parent: Schema.optional(Schema.String) }),
  tabs: Schema.Array(WritingTab),
  previousOutline: Schema.NullOr(Schema.Array(OutlineItem)),
  step: Step,
  /** The tab the agent is on, as part/key: where Follow agent goes. */
  sectionKey: Schema.NullOr(Schema.String),
  /** One short sentence: what the agent is doing now. */
  note: Schema.String,
  agent: Person,
  clientName: Schema.NullOr(Schema.String),
  startedAt: Schema.String,
  activeAt: Schema.String,
  stalled: Schema.Boolean,
  /** Newest first. */
  events: Schema.Array(WritingEvent),
  /** The viewer may discard it: a person who owns the spec, or an admin. */
  mayDiscard: Schema.Boolean,
});
export type WritingSession = typeof WritingSession.Type;
