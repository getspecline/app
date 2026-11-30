# Workspaces, mentions and spec state: design

Agreed on 2026-11-30. Three features, each with its own implementation plan, built in this order:

1. Changing spec state from the web app
2. Mentioning people in comments
3. Workspaces (multitenancy)

The first two are small and independent. Workspaces touches every query; adding the workspace filter to the two new features afterwards is mechanical.

## 1. Changing spec state

Today the web app can only approve or request changes. Asking for a review exists only over MCP, and nothing sets `rejected`.

The status pill on the spec page becomes a menu for the spec's owner and admins. It offers only the moves that fit the current state. Everyone else sees the pill as it is today.

| Current state | Move | Result |
| --- | --- | --- |
| Draft, In progress | Request review (pick reviewers) | In review |
| In review | Withdraw from review | In progress, pending reviews dropped |
| Draft, In progress, In review | Reject, with an optional reason | Rejected |
| Rejected | Reopen | In progress |
| Approved | none | A new revision starts the cycle, as today |

Rules:

- Approved comes only from reviewers approving. There is no way to set it by hand.
- Request review reuses the core rule the MCP tool already uses; it gets an HTTP endpoint and a dialog with a reviewer picker.
- Withdraw, Reject and Reopen are new core functions. People only; agents can still request a review.
- Every move writes an event. Rejecting or reopening someone else's spec notifies its owner (new notification kinds `rejected` and `reopened`).
- Asking for a review is for the owner or an admin too, also over MCP (an agent counts as the person it works for).
- Rejecting a proposal on a document that has an approved revision rejects only that revision; the document stays approved.
- Ending a review (withdraw or reject) removes the reviewers' unread review requests.
- A reject reason becomes a comment thread on the whole spec.
- A move from a state the document is no longer in fails with `WrongStatus`; the page shows the message and refetches.

Tests: one per move for the allowed case, the wrong-state case, and the not-allowed case (not owner or admin, or an agent).

## 2. Mentions in comments

Writing:

- Typing `@` in a comment or reply box opens a list of the workspace's active members, narrowed as you type. Arrow keys and Enter pick one.
- The mention is stored in the comment body as a token carrying the member's id. It is shown as a name chip with the member's current name.

Server:

- On save, the server reads the tokens and fails with `InvalidInput` when an id is not an active member.
- Each mentioned person gets a `mentioned` notification that opens the thread. It replaces the `thread_started` or `replied` notification they would otherwise get for the same comment. Nobody is notified about their own comment.
- The comment view carries the mentioned people (id and name), so the UI needs no second lookup.
- A "people" endpoint returns id and name of active members for the autocomplete.

Agents can mention people with the same token; the guide explains it.

Left out: mentioning agents, groups or `@everyone`, mentions in the spec text, email notifications.

Tests: token parsing, unknown or removed member, one notification per mentioned person per comment, no notification to oneself.

## 3. Workspaces

One account can belong to several workspaces. Anyone can sign up and create one.

Data:

- New `workspaces` table: id, slug (unique), name, created at.
- `members` becomes "a person in a workspace". It gains `workspaceId`; email and `userId` are unique per workspace instead of globally. One account can have several member rows.
- `documents` and `files` gain `workspaceId`. Document slugs are unique per workspace.
- Revisions, sections, reviews, events, comments, notifications and agent names are unchanged: they already point at a member or a document.
- The migration creates one workspace and moves all existing rows into it.

Access:

- `Actor` gains `workspaceId`. Every core query filters by it.
- A forgotten filter would leak one company's specs to another, so each core module gets a test that an actor from a second workspace sees and can change nothing.

Sign-up and invites:

- Sign-up is open. Someone with no workspace lands on "Create your workspace" and becomes its admin.
- Invites stay as they are, per workspace: an admin adds an email. Signing in links every pending invite for that email.
- Invites are linked only for a proven email address (Google, or a verified email). Local email-and-password without verification does not prove ownership.
- The last-admin rule applies per workspace.

Web app:

- URLs become `/:workspace/specs/:slug`, and likewise for the other pages.
- The top bar gets a workspace switcher with "Create workspace". The last workspace used is remembered.
- Settings gets a page to rename the workspace.

Agents:

- The MCP address stays the same for everyone.
- The consent screen asks which workspace. The connection is stored against that member row, so every tool call acts in that workspace. Tools are unchanged. A second workspace needs a second connection.

Left out:

- Projects. `workspaceId` on documents leaves room for `projectId` later.
- Deleting a workspace, moving specs between workspaces, billing.
- Better Auth's organization plugin: it would duplicate the `members` table that all history points at.
