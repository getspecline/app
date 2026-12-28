import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as Schema from "effect/Schema";
import { KnowledgeItem, KnowledgeMove, KnowledgeView } from "./knowledge.ts";
import { Conflict, AlreadyDecided, InvalidInput, NotAllowed, NotFound, WrongStatus } from "./errors.ts";
import {
  Comment,
  CommentThread,
  ConnectedAgent,
  Decision,
  DocumentSummary,
  DocumentView,
  Feedback,
  FeedbackKind,
  Inbox,
  Membership,
  Part,
  Person,
  Priority,
  Quote,
  Reaction,
  ReactionEmoji,
  Resolution,
  Role,
  Status,
  TeamMember,
  Workspace,
  WritingSession,
} from "./model.ts";

/**
 * Every endpoint acts in the workspace this request header names (its slug), except `me` and
 * `createWorkspace`, which need none. A missing header, an unknown workspace or one the account is
 * not in answers 401.
 */
export const WORKSPACE_HEADER = "x-specline-workspace";

/** The signed-in account and the workspaces it is in. Needs no workspace header. */
/** `emailVerified`: the account followed the link mailed to it; only then does it join the workspaces it is invited to. */
export const Me = Schema.Struct({ name: Schema.String, email: Schema.String, emailVerified: Schema.Boolean, workspaces: Schema.Array(Membership) });
export type Me = typeof Me.Type;

const IdParams = Schema.Struct({ id: Schema.String });

export const GetMe = HttpApiEndpoint.get("me", "/api/me", { success: Me, error: HttpApiError.Unauthorized });

export const ListDocuments = HttpApiEndpoint.get("list", "/api/documents", {
  success: Schema.Array(DocumentSummary),
  error: HttpApiError.Unauthorized,
});

export const GetDocument = HttpApiEndpoint.get("get", "/api/documents/:id", {
  params: IdParams,
  query: Schema.Struct({ revision: Schema.optional(Schema.String) }),
  success: DocumentView,
  error: [HttpApiError.Unauthorized, NotFound],
});

export const Decide = HttpApiEndpoint.post("decide", "/api/documents/:id/decision", {
  params: IdParams,
  payload: Schema.Struct({ decision: Decision, reason: Schema.optional(Schema.String) }),
  success: Schema.Struct({ status: Status }),
  error: [HttpApiError.Unauthorized, NotFound, NotAllowed, AlreadyDecided, WrongStatus, InvalidInput],
});

/** Asks members (by id or email) to review the latest revision. The owner or an admin. */
export const RequestReview = HttpApiEndpoint.post("requestReview", "/api/documents/:id/review", {
  params: IdParams,
  payload: Schema.Struct({ reviewers: Schema.Array(Schema.String) }),
  success: Schema.Struct({ status: Status }),
  error: [HttpApiError.Unauthorized, NotFound, NotAllowed, WrongStatus],
});

/** Withdraws a review, rejects the document (with an optional reason) or reopens a rejected one. The owner or an admin. */
export const MoveDocument = HttpApiEndpoint.post("move", "/api/documents/:id/move", {
  params: IdParams,
  payload: Schema.Struct({
    move: Schema.Literals(["withdraw", "reject", "reopen"]),
    /** For reject only. */
    reason: Schema.optional(Schema.String.check(Schema.isMaxLength(10_000))),
  }),
  success: Schema.Struct({ status: Status }),
  error: [HttpApiError.Unauthorized, NotFound, NotAllowed, WrongStatus, InvalidInput],
});

/**
 * What the onboarding needs: where agents connect, which ones this person has connected, and whether
 * they ever connected one (true even after disconnecting them all).
 */
export const ListAgents = HttpApiEndpoint.get("agents", "/api/agents", {
  success: Schema.Struct({ mcpUrl: Schema.String, agents: Schema.Array(ConnectedAgent), everConnected: Schema.Boolean }),
  error: HttpApiError.Unauthorized,
});

/**
 * People only: a document's tags, due date, priority and assignee. Only the fields given change; null
 * clears a due date, a priority or the assignee. Answers the document's summary as it now is.
 */
export const UpdateFields = HttpApiEndpoint.post("updateFields", "/api/documents/:id/fields", {
  params: IdParams,
  payload: Schema.Struct({
    tags: Schema.optional(Schema.Array(Schema.String)),
    dueDate: Schema.optional(Schema.NullOr(Schema.String)),
    priority: Schema.optional(Schema.NullOr(Priority)),
    assigneeId: Schema.optional(Schema.NullOr(Schema.String)),
  }),
  success: DocumentSummary,
  error: [HttpApiError.Unauthorized, NotFound, NotAllowed, InvalidInput],
});

/**
 * The owner or an admin, people only: who the document goes to for review, by member id. While it is
 * in review, someone added is asked on the revision and someone removed is no longer waited for; when
 * everyone left has approved, it is approved. Answers the document's summary as it now is.
 */
export const SetReviewers = HttpApiEndpoint.post("setReviewers", "/api/documents/:id/reviewers", {
  params: IdParams,
  payload: Schema.Struct({ reviewers: Schema.Array(Schema.String) }),
  success: DocumentSummary,
  error: [HttpApiError.Unauthorized, NotFound, NotAllowed, InvalidInput],
});

/** The agent writing this document tab by tab, or null when none is. */
export const GetWriting = HttpApiEndpoint.get("getWriting", "/api/documents/:id/writing", {
  params: IdParams,
  success: Schema.NullOr(WritingSession),
  error: [HttpApiError.Unauthorized, NotFound],
});

/** The owner or an admin, people only: stop an agent's writing session. A spec with no revision is deleted with it. */
export const DiscardWriting = HttpApiEndpoint.delete("discardWriting", "/api/documents/:id/writing", {
  params: IdParams,
  success: Schema.Struct({ deleted: Schema.Boolean }),
  error: [HttpApiError.Unauthorized, NotFound, NotAllowed],
});

const knowledgeList = HttpApiEndpoint.get("knowledgeList","/api/knowledge",{
  success:Schema.Array(KnowledgeItem), error:HttpApiError.Unauthorized,
});
const knowledgeGet = HttpApiEndpoint.get("knowledgeGet","/api/knowledge/:slug",{
  params:Schema.Struct({slug:Schema.String}), success:KnowledgeView, error:[HttpApiError.Unauthorized,NotFound],
});
const knowledgeMove = HttpApiEndpoint.post("knowledgeMove", "/api/knowledge/:slug/move", {
  params: Schema.Struct({ slug: Schema.String }), payload: KnowledgeMove,
  success: Schema.Struct({ slug: Schema.String, parentSlug: Schema.NullOr(Schema.String) }),
  error: [HttpApiError.Unauthorized, NotFound, Conflict, InvalidInput],
});
const knowledgeFlagRegression = HttpApiEndpoint.post("knowledgeFlagRegression", "/api/knowledge/:slug/regression", {
  params: Schema.Struct({ slug: Schema.String }),
  payload: Schema.Struct({ revision: Schema.Int, warningId: Schema.String.check(Schema.isUUID()) }),
  success: Schema.Struct({ blockId: Schema.String }),
  error: [HttpApiError.Unauthorized, NotFound, NotAllowed, Conflict],
});
const knowledgeVerify = HttpApiEndpoint.post("knowledgeVerify","/api/knowledge/:slug/verify",{
  params:Schema.Struct({slug:Schema.String}),payload:Schema.Struct({revision:Schema.Number,blockId:Schema.String,verified:Schema.optional(Schema.Boolean)}),
  success:Schema.Struct({blockId:Schema.String}),error:[HttpApiError.Unauthorized,NotFound,NotAllowed,Conflict,InvalidInput],
});

export class DocumentsGroup extends HttpApiGroup.make("documents")
  .add(knowledgeList).add(knowledgeGet).add(knowledgeMove).add(knowledgeVerify).add(knowledgeFlagRegression)
  .add(GetMe)
  .add(ListDocuments)
  .add(GetDocument)
  .add(Decide)
  .add(RequestReview)
  .add(MoveDocument)
  .add(ListAgents)
  .add(UpdateFields)
  .add(SetReviewers)
  .add(GetWriting)
  .add(DiscardWriting) {}

// ---------- Comments ----------

const CommentBody = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(10_000));

/** Every thread on a document, with the outdated flag computed against one revision (as for `get`). */
export const ListThreads = HttpApiEndpoint.get("listThreads", "/api/documents/:id/threads", {
  params: IdParams,
  query: Schema.Struct({
    /** "approved" (default, falling back to latest), "latest" or a revision number. */
    revision: Schema.optional(Schema.String),
    /** "all" (default) or "open". */
    status: Schema.optional(Schema.Literals(["open", "all"])),
  }),
  success: Schema.Array(CommentThread),
  error: [HttpApiError.Unauthorized, NotFound],
});

export const StartThread = HttpApiEndpoint.post("startThread", "/api/documents/:id/threads", {
  params: IdParams,
  payload: Schema.Struct({
    /** The revision number being read; defaults to the latest. */
    revision: Schema.optional(Schema.Number),
    /** Null for a general thread, on the whole document: then no section or quote. */
    part: Schema.NullOr(Part),
    /** The section's key within the part. */
    section: Schema.optional(Schema.String),
    /** Leave out to comment on the whole section. */
    quote: Schema.optional(Quote),
    body: CommentBody,
  }),
  success: CommentThread,
  error: [HttpApiError.Unauthorized, NotFound, InvalidInput],
});

export const Reply = HttpApiEndpoint.post("reply", "/api/threads/:id/comments", {
  params: IdParams,
  payload: Schema.Struct({ body: CommentBody }),
  success: Comment,
  error: [HttpApiError.Unauthorized, NotFound, InvalidInput],
});

/** Resolves (author, document owner or admin) or reopens (anyone). Setting the current state again is a no-op. */
export const SetResolved = HttpApiEndpoint.post("setResolved", "/api/threads/:id/resolution", {
  params: IdParams,
  payload: Schema.Struct({ resolved: Schema.Boolean }),
  success: Schema.Struct({ id: Schema.String, resolved: Schema.NullOr(Resolution) }),
  error: [HttpApiError.Unauthorized, NotFound, NotAllowed],
});

/** Adds the emoji for the current member, or takes it away if they already reacted with it. */
export const ToggleReaction = HttpApiEndpoint.post("toggleReaction", "/api/comments/:id/reactions", {
  params: IdParams,
  payload: Schema.Struct({ emoji: ReactionEmoji }),
  success: Schema.Struct({ reactions: Schema.Array(Reaction) }),
  error: [HttpApiError.Unauthorized, NotFound, NotAllowed, InvalidInput],
});

/** Deletes one's own comment. `threadDeleted` is true when the whole thread went with it. */
export const DeleteComment = HttpApiEndpoint.delete("deleteComment", "/api/comments/:id", {
  params: IdParams,
  success: Schema.Struct({ threadDeleted: Schema.Boolean }),
  error: [HttpApiError.Unauthorized, NotFound, NotAllowed],
});

/** The workspace's active people, by name: who can be mentioned in a comment. */
export const ListPeople = HttpApiEndpoint.get("listPeople", "/api/people", {
  success: Schema.Array(Person),
  error: HttpApiError.Unauthorized,
});

export class CommentsGroup extends HttpApiGroup.make("comments")
  .add(ListThreads)
  .add(StartThread)
  .add(Reply)
  .add(SetResolved)
  .add(ToggleReaction)
  .add(DeleteComment)
  .add(ListPeople) {}

// ---------- Settings: team and agents ----------

export const ListTeam = HttpApiEndpoint.get("listTeam", "/api/team", {
  success: Schema.Array(TeamMember),
  error: HttpApiError.Unauthorized,
});

/** Admins only. Inviting someone lets them create an account with that email. */
export const InviteMember = HttpApiEndpoint.post("inviteMember", "/api/team", {
  payload: Schema.Struct({
    email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)),
    name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
    role: Role,
  }),
  success: TeamMember,
  error: [HttpApiError.Unauthorized, NotAllowed, InvalidInput],
});

/** Admins only; the workspace always keeps at least one admin. */
export const ChangeRole = HttpApiEndpoint.post("changeRole", "/api/team/:id/role", {
  params: IdParams,
  payload: Schema.Struct({ role: Role }),
  success: TeamMember,
  error: [HttpApiError.Unauthorized, NotFound, NotAllowed],
});

/** Admins only; the last admin cannot be removed. Their past work keeps their name. */
export const RemoveMember = HttpApiEndpoint.delete("removeMember", "/api/team/:id", {
  params: IdParams,
  success: Schema.Struct({ id: Schema.String }),
  error: [HttpApiError.Unauthorized, NotFound, NotAllowed],
});

/** Revokes an agent the signed-in person connected: its tokens stop working at once. */
export const DisconnectAgent = HttpApiEndpoint.delete("disconnectAgent", "/api/agents/:clientId", {
  params: Schema.Struct({ clientId: Schema.String }),
  success: Schema.Struct({ clientId: Schema.String }),
  error: [HttpApiError.Unauthorized, NotFound],
});

/** Names an agent the signed-in person connected (trimmed, 1–60 characters); null goes back to the client name. */
export const RenameAgent = HttpApiEndpoint.post("renameAgent", "/api/agents/:clientId/name", {
  params: Schema.Struct({ clientId: Schema.String }),
  payload: Schema.Struct({ name: Schema.NullOr(Schema.String) }),
  success: ConnectedAgent,
  error: [HttpApiError.Unauthorized, NotFound, InvalidInput],
});

/**
 * Sets which of the signed-in account's workspaces an agent it is allowing works in: all of them,
 * including ones it joins later, or the listed workspaces (slugs). Account-wide, so no workspace
 * header. The consent page calls it before posting the consent; it grants nothing until the person
 * has also allowed the agent, and replaces what an earlier authorization chose.
 */
export const GrantAgent = HttpApiEndpoint.post("grantAgent", "/api/agents/:clientId/access", {
  params: Schema.Struct({ clientId: Schema.String }),
  payload: Schema.Struct({ all: Schema.Boolean, workspaces: Schema.Array(Schema.String) }),
  success: Schema.Struct({ clientId: Schema.String }),
  error: [HttpApiError.Unauthorized, NotFound, InvalidInput],
});

/** Revokes a team member's agent. Admins for anyone; members only for themselves. */
export const DisconnectMemberAgent = HttpApiEndpoint.delete("disconnectMemberAgent", "/api/team/:id/agents/:clientId", {
  params: Schema.Struct({ id: Schema.String, clientId: Schema.String }),
  success: Schema.Struct({ clientId: Schema.String }),
  error: [HttpApiError.Unauthorized, NotFound, NotAllowed],
});

export class SettingsGroup extends HttpApiGroup.make("settings")
  .add(ListTeam)
  .add(InviteMember)
  .add(ChangeRole)
  .add(RemoveMember)
  .add(DisconnectAgent)
  .add(RenameAgent)
  .add(GrantAgent)
  .add(DisconnectMemberAgent) {}

// ---------- Notifications ----------

/** The signed-in member's newest notifications, newest first, with the unread count. */
export const ListNotifications = HttpApiEndpoint.get("listNotifications", "/api/notifications", {
  success: Inbox,
  error: HttpApiError.Unauthorized,
});

/** Marks one of the member's own notifications read. Answers with what is still unread. */
export const MarkNotificationRead = HttpApiEndpoint.post("markNotificationRead", "/api/notifications/:id/read", {
  params: IdParams,
  success: Schema.Struct({ unread: Schema.Number }),
  error: [HttpApiError.Unauthorized, NotFound],
});

export const MarkAllNotificationsRead = HttpApiEndpoint.post("markAllNotificationsRead", "/api/notifications/read", {
  success: Schema.Struct({ unread: Schema.Number }),
  error: HttpApiError.Unauthorized,
});

export class NotificationsGroup extends HttpApiGroup.make("notifications")
  .add(ListNotifications)
  .add(MarkNotificationRead)
  .add(MarkAllNotificationsRead) {}

// ---------- Workspaces ----------

const WorkspaceName = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(60));

/** Creates a workspace; the caller becomes its admin. Needs no workspace header. */
export const CreateWorkspace = HttpApiEndpoint.post("createWorkspace", "/api/workspaces", {
  payload: Schema.Struct({ name: WorkspaceName }),
  success: Membership,
  error: [HttpApiError.Unauthorized, InvalidInput],
});

/** Renames the current workspace. Admins only. Its address stays. */
export const RenameWorkspace = HttpApiEndpoint.post("renameWorkspace", "/api/workspace/name", {
  payload: Schema.Struct({ name: WorkspaceName }),
  success: Workspace,
  error: [HttpApiError.Unauthorized, NotAllowed, InvalidInput],
});

export class WorkspacesGroup extends HttpApiGroup.make("workspaces").add(CreateWorkspace).add(RenameWorkspace) {}

/** The JSON API the web app calls. The server implements it; the web app derives a typed client from it. */
// ---------- Feedback ----------

/** Anyone in the workspace, not agents: an idea, a problem or anything else, with the page it was sent from. */
export const SendFeedback = HttpApiEndpoint.post("sendFeedback", "/api/feedback", {
  payload: Schema.Struct({
    kind: FeedbackKind,
    body: Schema.String.check(Schema.isMaxLength(5000)),
    page: Schema.optional(Schema.String.check(Schema.isMaxLength(500))),
  }),
  success: Feedback,
  error: [HttpApiError.Unauthorized, NotAllowed, InvalidInput],
});

/** Admins only: what the workspace sent, newest first. */
export const ListFeedback = HttpApiEndpoint.get("listFeedback", "/api/feedback", {
  success: Schema.Array(Feedback),
  error: [HttpApiError.Unauthorized, NotAllowed],
});

export class FeedbackGroup extends HttpApiGroup.make("feedback").add(SendFeedback).add(ListFeedback) {}

export class Api extends HttpApi.make("specline").add(DocumentsGroup).add(CommentsGroup).add(SettingsGroup).add(NotificationsGroup).add(WorkspacesGroup).add(FeedbackGroup) {}
