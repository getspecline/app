# Spec State Actions Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let a spec's owner or an admin request a review, withdraw it, reject the spec and reopen it from the status pill on the spec page.

**Architecture:** The rules live in `packages/core/src/documents.ts` next to `requestReview` and `decide`. The server tells the page which moves the signed-in person may make (`moves` on `DocumentView`), so the UI holds no rules of its own. Two new HTTP endpoints carry the moves; the status pill becomes a menu when `moves` is not empty.

**Tech Stack:** Effect 4 (core, HTTP API), Drizzle on Postgres, vitest against real Postgres, React 19 with TanStack Query and Router.

Design: `docs/plans/2026-11-30-workspaces-mentions-state-design.md`, section 1.

---

## Read this first

**The rules being built**

| Status | Moves offered | Result |
| --- | --- | --- |
| `draft`, `in_progress` | Request review, Reject | `in_review` / `rejected` |
| `in_review` | Withdraw, Reject | `in_progress` / `rejected` |
| `rejected` | Reopen | `in_progress` |
| `approved`, a newer revision waits | Request review | `in_review` |
| `approved`, nothing newer | none | |

- Only the document's owner or an admin may make a move. This now also applies to `requestReview` over MCP (an agent counts as the person it works for).
- Withdraw, Reject and Reopen are for people only (`actor.viaAgent` is refused).
- Rejecting a proposal on a document that already has an approved revision does not reject the document: the proposed revision becomes `rejected` and the document goes back to `approved`.
- Ending a review (withdraw or reject) deletes the pending `reviews` rows and the reviewers' unread `review_requested` notifications, so nobody is sent to a review that no longer exists.
- A reject reason becomes a general comment thread (part and section null, no review), like a reviewer's note in `decide`.
- `notifications.kind` is a `text` column with a TypeScript-only enum. Adding kinds needs no SQL migration.

**How things are done here**

- Core functions take an `Actor` first, run in `transaction(Effect.gen(...))`, fail with the tagged errors from `packages/contract/src/errors.ts`, write an event with `record(...)` and tell people with `notify(...)`. Read `requestReview` and `decide` in `packages/core/src/documents.ts` before writing anything.
- Tests run against real Postgres, one fresh database per test file (`packages/core/src/test/db.ts`). No mocks. Start Postgres with `pnpm db:up`.
- Error messages are plain sentences that say what to do next.

**Version control**

Use GitButler (`but`), never `git commit`. All commits of this plan go on the branch `spec-state-actions`. The working tree holds uncommitted changes from other work (among them a hunk in `apps/web/src/pages/Spec.tsx`): commit only the files and hunks this plan made. For each commit:

```bash
but diff
```

then, with the ids of this task's changes from that output:

```bash
but commit -b spec-state-actions -m "<message>" <id> <id>
```

End every commit message with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Do not push.

---

### Task 0: Baseline

**Step 1: Start Postgres**

Run: `pnpm db:up`

**Step 2: Run the suites this plan touches**

Run: `pnpm --filter @specline/core test && pnpm --filter @specline/contract test && pnpm --filter @specline/ui test && pnpm typecheck`
Expected: all pass. If something already fails, stop and report it.

---

### Task 1: `moves` on the document view, and the new notification kinds

**Files:**
- Modify: `packages/contract/src/model.ts` (`DocumentView`, `NotificationKind`)
- Modify: `packages/core/src/db/schema.ts` (`notifications.kind` enum)
- Modify: `packages/core/src/documents.ts` (`movesFor`, `getDocument`)
- Modify: `packages/ui/src/app/Inbox.tsx` (`VERB`), `packages/ui/src/app/Inbox.test.ts`
- Create: `packages/core/src/moves.test.ts`

**Step 1: Write the failing tests**

Create `packages/core/src/moves.test.ts`:

```ts
import type { Actor } from "@specline/contract";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import { createDocument, decide, getDocument, requestReview, submitRevision } from "./documents.ts";
import { addMember } from "./members.ts";
import { testDatabase } from "./test/db.ts";

const db = await testDatabase();

/** Owns every document here; a plain member. */
let ilse: Actor;
let ilseAgent: Actor;
/** An admin who owns nothing. */
let tomas: Actor;
/** A plain member who owns nothing. */
let mira: Actor;

const spec = (title: string) => `---
title: ${title}
summary: ${title} in one line.
---

# Overview
A company sets a limit. Transfers above it wait for approval.

<!-- instructions -->

# Data
One new approval record per held transfer.
`;

/** The tagged error a failed effect ended with, or the success value. */
const outcome = async <A, E>(effect: Effect.Effect<A, E, any>) => {
  const exit = await db.exit(effect);
  if (Exit.isSuccess(exit)) return { ok: exit.value };
  const error = exit.cause.reasons.find((r) => r._tag === "Fail");
  return { error: error && "error" in error ? (error.error as { _tag: string }) : undefined };
};

const latest = (actor: Actor, id: string) => db.run(getDocument(id, { revision: "latest", actor }));
const draft = async (title: string) => (await db.run(createDocument(ilse, spec(title)))).id;
const inReview = async (title: string) => {
  const id = await draft(title);
  await db.run(requestReview(ilse, id, [tomas.memberId]));
  return id;
};

beforeAll(async () => {
  const [a, b, c] = await db.run(
    Effect.all([
      addMember({ email: "ilse@frontyr.example", name: "Ilse Brandt", role: "member" }),
      addMember({ email: "tomas@frontyr.example", name: "Tomás Reyes", role: "admin" }),
      addMember({ email: "mira@frontyr.example", name: "Mira Okafor", role: "member" }),
    ]),
  );
  ilse = { memberId: a.id, name: a.name, role: "member", viaAgent: false, clientName: null };
  ilseAgent = { ...ilse, viaAgent: true, clientName: "Claude Code" };
  tomas = { memberId: b.id, name: b.name, role: "admin", viaAgent: false, clientName: null };
  mira = { memberId: c.id, name: c.name, role: "member", viaAgent: false, clientName: null };
});

describe("moves", () => {
  it("offers the owner and an admin the moves that fit a draft, and nobody else any", async () => {
    const id = await draft("Moves on a draft");
    expect((await latest(ilse, id)).moves).toEqual(["request_review", "reject"]);
    expect((await latest(tomas, id)).moves).toEqual(["request_review", "reject"]);
    expect((await latest(mira, id)).moves).toEqual([]);
    expect((await latest(ilseAgent, id)).moves).toEqual([]);
  });

  it("offers withdraw and reject while in review", async () => {
    const id = await inReview("Moves in review");
    expect((await latest(ilse, id)).moves).toEqual(["withdraw", "reject"]);
  });

  it("offers nothing on an approved document until a newer revision waits", async () => {
    const id = await inReview("Moves when approved");
    await db.run(decide(tomas, id, "approved"));
    expect((await latest(ilse, id)).moves).toEqual([]);
    await db.run(submitRevision(ilse, id, spec("Moves when approved")));
    expect((await latest(ilse, id)).moves).toEqual(["request_review"]);
  });
});
```

**Step 2: Run them to see them fail**

Run: `pnpm --filter @specline/core exec vitest run src/moves.test.ts`
Expected: FAIL, `moves` is `undefined`.

**Step 3: Add `Move` to the contract**

In `packages/contract/src/model.ts`, after `Decision`:

```ts
/** What a person can do to a document's state from the spec page. */
export const Move = Schema.Literals(["request_review", "withdraw", "reject", "reopen"]);
export type Move = typeof Move.Type;
```

In `DocumentView`, after `revisions`:

```ts
  /** The state changes the current member may make now, in the order to offer them. Empty for agents and for anyone but the owner and admins. */
  moves: Schema.Array(Move),
```

Change `NotificationKind` and its comment:

```ts
/**
 * Why a member is told: a spec waits for their review; their spec was approved, had changes
 * requested, was rejected or was reopened; someone started a thread on their spec; someone replied
 * in a thread they took part in; someone else resolved a thread they started.
 */
export const NotificationKind = Schema.Literals(["review_requested", "approved", "changes_requested", "rejected", "reopened", "thread_started", "replied", "resolved"]);
```

Check `packages/contract/src/index.ts` exports everything from `model.ts`; if it lists names, add `Move`.

**Step 4: Add the kinds to the table definition**

In `packages/core/src/db/schema.ts`, the `notifications.kind` enum becomes:

```ts
    kind: text("kind", { enum: ["review_requested", "approved", "changes_requested", "rejected", "reopened", "thread_started", "replied", "resolved"] }).notNull(),
```

Run: `pnpm --filter @specline/core db:generate`
Expected: "No schema changes, nothing to migrate". If it writes a migration file, read it: it must contain no statement that changes data, and then it belongs in this commit.

**Step 5: Compute the moves in core**

In `packages/core/src/documents.ts`, add `type Move` to the import from `@specline/contract`, and above the `// ---------- Writing ----------` line:

```ts
/** The owner or an admin may move a document between states. An agent counts as the person it works for. */
const mayManage = (actor: Actor, document: Pick<DocumentRow, "ownerId">) => document.ownerId === actor.memberId || actor.role === "admin";

/** The state changes a person may make from the spec page now. Agents and bystanders get none. */
export const movesFor = (
  actor: Actor | null,
  document: Pick<DocumentRow, "ownerId" | "status" | "latestRevisionId" | "approvedRevisionId">,
): Move[] => {
  if (!actor || actor.viaAgent || !mayManage(actor, document)) return [];
  switch (document.status) {
    case "draft":
    case "in_progress":
      return ["request_review", "reject"];
    case "in_review":
      return ["withdraw", "reject"];
    case "rejected":
      return ["reopen"];
    case "approved":
      return document.latestRevisionId === document.approvedRevisionId ? [] : ["request_review"];
  }
};
```

`DocumentRow` already exists in this file (`decide` uses it). In `getDocument`, add to the `view` object after `revisions: history.map(info),`:

```ts
      moves: movesFor(options.actor ?? null, document),
```

**Step 6: Give the inbox its words**

In `packages/ui/src/app/Inbox.tsx`, add to `VERB` after `changes_requested`:

```ts
  rejected: "rejected",
  reopened: "reopened",
```

In `packages/ui/src/app/Inbox.test.ts`, next to the existing `notificationText` cases:

```ts
    expect(notificationText({ ...base, kind: "rejected" })).toBe("Ada rejected Permissioning");
    expect(notificationText({ ...base, kind: "reopened" })).toBe("Ada reopened Permissioning");
```

**Step 7: Run the tests**

Run: `pnpm --filter @specline/core exec vitest run src/moves.test.ts && pnpm --filter @specline/ui test && pnpm typecheck`
Expected: PASS. Typecheck may point at other places that build a `DocumentView` by hand (fixtures in `packages/ui` or `apps/web`); give those `moves: []`.

**Step 8: Commit**

Message: `Tell the spec page which state changes its reader may make`

---

### Task 2: Tighten `requestReview`

**Files:**
- Modify: `packages/core/src/documents.ts` (`requestReview`)
- Test: `packages/core/src/moves.test.ts`

**Step 1: Write the failing test**

Append to `moves.test.ts`:

```ts
describe("requestReview", () => {
  it("is for the owner and admins only", async () => {
    const id = await draft("Who may ask for review");
    expect((await outcome(requestReview(mira, id, [tomas.memberId]))).error?._tag).toBe("NotAllowed");
    expect((await db.run(requestReview(tomas, id, [mira.memberId]))).status).toBe("in_review");
  });
});
```

**Step 2: Run it to see it fail**

Run: `pnpm --filter @specline/core exec vitest run src/moves.test.ts -t "owner and admins only"`
Expected: FAIL, Mira's request succeeds.

**Step 3: Add the rules**

In `requestReview`, right after `const document = yield* findDocument(idOrSlug);`:

```ts
      if (!mayManage(actor, document)) {
        return yield* new NotAllowed({ reason: "Only the document's owner or an admin can ask for a review." });
      }
      if (document.status === "rejected") {
        return yield* new WrongStatus({ status: document.status, reason: "This document was rejected. A person has to reopen it first." });
      }
```

(The rejected case gets its test in Task 4, once a document can be rejected.)

Update the function's doc comment: add "Only the owner or an admin may ask."

**Step 4: Run the whole core suite**

Run: `pnpm --filter @specline/core test`
Expected: PASS. If an existing test has a plain member asking for review of someone else's document, change that test to use the owner; do not loosen the rule.

**Step 5: Commit**

Message: `Let only the owner or an admin ask for a review`

---

### Task 3: Withdraw from review

**Files:**
- Modify: `packages/core/src/documents.ts`
- Test: `packages/core/src/moves.test.ts`

**Step 1: Write the failing tests**

Add `withdrawReview` to the `./documents.ts` import, add `import { listNotifications } from "./notifications.ts";`, and append:

```ts
describe("withdrawReview", () => {
  it("takes a document out of review and clears what the reviewers were asked", async () => {
    const id = await inReview("Withdrawn");
    expect((await db.run(withdrawReview(ilse, id))).status).toBe("in_progress");

    const view = await latest(tomas, id);
    expect(view.document.status).toBe("in_progress");
    expect(view.document.waitingForMe).toBe(false);
    expect(view.revision.state).toBe("draft");
    expect(view.reviews).toEqual([]);
    const inbox = await db.run(listNotifications(tomas));
    expect(inbox.notifications.filter((n) => n.document.id === id)).toEqual([]);
  });

  it("can be asked again afterwards", async () => {
    const id = await inReview("Withdrawn and asked again");
    await db.run(withdrawReview(ilse, id));
    expect((await db.run(requestReview(ilse, id, [tomas.memberId]))).status).toBe("in_review");
    expect((await latest(tomas, id)).document.waitingForMe).toBe(true);
  });

  it("refuses a document that is not in review, bystanders and agents", async () => {
    const notInReview = await draft("Not in review");
    expect((await outcome(withdrawReview(ilse, notInReview))).error?._tag).toBe("WrongStatus");
    const id = await inReview("Guarded withdraw");
    expect((await outcome(withdrawReview(mira, id))).error?._tag).toBe("NotAllowed");
    expect((await outcome(withdrawReview(ilseAgent, id))).error?._tag).toBe("NotAllowed");
  });
});
```

**Step 2: Run them to see them fail**

Run: `pnpm --filter @specline/core exec vitest run src/moves.test.ts -t "withdrawReview"`
Expected: FAIL, `withdrawReview` is not exported.

**Step 3: Implement**

In `packages/core/src/documents.ts`, add `notifications` to the `schema` destructuring at the top. Below `mayManage` and `movesFor`, add the helpers the next three tasks share:

```ts
/** For moves only a person may make, and only on a document they own or as an admin. */
const managerOnly = (actor: Actor, document: DocumentRow, what: string) =>
  actor.viaAgent
    ? Effect.fail(new NotAllowed({ reason: `Agents cannot ${what}. A person has to do that.` }))
    : mayManage(actor, document)
      ? Effect.void
      : Effect.fail(new NotAllowed({ reason: `Only the document's owner or an admin can ${what}.` }));

/** Sets a document's status, failing when someone else changed it since it was read. */
const moveStatus = (document: DocumentRow, status: DocumentRow["status"]) =>
  Effect.gen(function* () {
    const moved = yield* query((db) =>
      db
        .update(documents)
        .set({ status, updatedAt: new Date() })
        .where(and(eq(documents.id, document.id), eq(documents.status, document.status)))
        .returning({ id: documents.id }),
    );
    if (moved.length === 0) {
      return yield* new WrongStatus({ status: document.status, reason: "Someone changed this document just now. Reload it and try again." });
    }
  });

/** Ends a review nobody finished: the pending reviews go, and so do the unread requests for them. */
const endReview = (documentId: string, revisionId: string) =>
  Effect.gen(function* () {
    yield* query((db) => db.delete(reviews).where(and(eq(reviews.revisionId, revisionId), eq(reviews.decision, "pending"))));
    yield* query((db) =>
      db
        .delete(notifications)
        .where(and(eq(notifications.documentId, documentId), eq(notifications.kind, "review_requested"), isNull(notifications.readAt))),
    );
  });
```

After `decide`, add:

```ts
/** Takes a document out of review, back to In progress. The owner or an admin; people only. */
export const withdrawReview = (actor: Actor, idOrSlug: string) =>
  transaction(
    Effect.gen(function* () {
      const document = yield* findDocument(idOrSlug);
      yield* managerOnly(actor, document, "withdraw a review");
      if (document.status !== "in_review") {
        return yield* new WrongStatus({ status: document.status, reason: "This document is not in review." });
      }
      const revisionId = document.latestRevisionId!;
      yield* moveStatus(document, "in_progress");
      yield* endReview(document.id, revisionId);
      // As submitRevision leaves it: a proposal while an approved revision is live, else a draft.
      yield* query((db) =>
        db.update(revisions).set({ state: document.approvedRevisionId ? "proposed" : "draft" }).where(eq(revisions.id, revisionId)),
      );
      yield* record(actor, document.id, "review_withdrawn");
      return { id: document.id, status: "in_progress" as const };
    }),
  );
```

Check `packages/core/src/index.ts` re-exports everything from `documents.ts`; if it lists names, add `withdrawReview` and `movesFor`.

**Step 4: Run the tests**

Run: `pnpm --filter @specline/core exec vitest run src/moves.test.ts`
Expected: PASS.

**Step 5: Commit**

Message: `Let the owner or an admin withdraw a spec from review`

---

### Task 4: Reject

**Files:**
- Modify: `packages/core/src/documents.ts`
- Test: `packages/core/src/moves.test.ts`

**Step 1: Write the failing tests**

Add `rejectDocument` to the import, add `import { listThreads } from "./comments.ts";`, and append:

```ts
describe("rejectDocument", () => {
  it("rejects a draft, keeps the reason as a thread on the whole spec and tells the owner", async () => {
    const id = await draft("Rejected with a reason");
    const done = await db.run(rejectDocument(tomas, id, "  We are not building this.  "));
    expect(done.status).toBe("rejected");

    const view = await latest(ilse, id);
    expect(view.document.status).toBe("rejected");
    expect(view.revision.state).toBe("rejected");
    expect(view.moves).toEqual(["reopen"]);
    const threads = await db.run(listThreads(ilse, id, { revision: "latest" }));
    expect(threads).toEqual([expect.objectContaining({ id: done.threadId, part: null, review: null })]);
    expect(threads[0]!.comments[0]!.body).toBe("We are not building this.");
    const inbox = await db.run(listNotifications(ilse));
    expect(inbox.notifications[0]).toMatchObject({ kind: "rejected", document: { id }, threadId: done.threadId });
  });

  it("needs no reason", async () => {
    const id = await draft("Rejected without a reason");
    expect(await db.run(rejectDocument(ilse, id))).toMatchObject({ status: "rejected", threadId: null });
  });

  it("ends the review of a document in review", async () => {
    const id = await inReview("Rejected in review");
    await db.run(rejectDocument(ilse, id));
    const view = await latest(tomas, id);
    expect(view.reviews).toEqual([]);
    expect(view.document.waitingForMe).toBe(false);
  });

  it("rejects only the proposal when an approved revision is live", async () => {
    const id = await inReview("Rejected proposal");
    await db.run(decide(tomas, id, "approved"));
    await db.run(submitRevision(ilse, id, spec("Rejected proposal")));
    await db.run(requestReview(ilse, id, [tomas.memberId]));

    expect((await db.run(rejectDocument(tomas, id))).status).toBe("approved");
    const view = await latest(ilse, id);
    expect(view.document.status).toBe("approved");
    expect(view.approvedRevisionNumber).toBe(1);
    expect(view.revision).toMatchObject({ number: 2, state: "rejected" });
  });

  it("refuses a document already rejected or approved, bystanders and agents", async () => {
    const rejected = await draft("Rejected twice");
    await db.run(rejectDocument(ilse, rejected));
    expect((await outcome(rejectDocument(ilse, rejected))).error?._tag).toBe("WrongStatus");

    const approved = await inReview("Approved, then rejected");
    await db.run(decide(tomas, approved, "approved"));
    expect((await outcome(rejectDocument(ilse, approved))).error?._tag).toBe("WrongStatus");

    const id = await draft("Guarded reject");
    expect((await outcome(rejectDocument(mira, id))).error?._tag).toBe("NotAllowed");
    expect((await outcome(rejectDocument(ilseAgent, id))).error?._tag).toBe("NotAllowed");
  });

  it("cannot be sent to review while rejected", async () => {
    const id = await draft("Rejected, then review");
    await db.run(rejectDocument(ilse, id));
    expect((await outcome(requestReview(ilse, id, [tomas.memberId]))).error?._tag).toBe("WrongStatus");
  });
});
```

**Step 2: Run them to see them fail**

Run: `pnpm --filter @specline/core exec vitest run src/moves.test.ts -t "rejectDocument"`
Expected: FAIL, `rejectDocument` is not exported.

**Step 3: Implement**

After `withdrawReview`:

```ts
/** How long a reject reason may be; the same as a comment, which it becomes. */
const MAX_REASON = 10_000;

/**
 * Says this will not be done. The latest revision becomes rejected and any review of it ends. A
 * document with an approved revision stays approved: only the proposal is rejected. The optional
 * reason becomes a general thread on the document. The owner or an admin; people only.
 */
export const rejectDocument = (actor: Actor, idOrSlug: string, reason?: string) =>
  transaction(
    Effect.gen(function* () {
      const note = reason?.trim() || null;
      if (note && note.length > MAX_REASON) return yield* new InvalidInput({ reason: `A reason can be at most ${MAX_REASON} characters.` });
      const document = yield* findDocument(idOrSlug);
      yield* managerOnly(actor, document, "reject a document");
      if (document.status === "rejected") {
        return yield* new WrongStatus({ status: document.status, reason: "This document is already rejected." });
      }
      if (document.status === "approved") {
        return yield* new WrongStatus({ status: document.status, reason: "This document is approved. Ask for a review of a new revision to change it." });
      }
      const revisionId = document.latestRevisionId!;
      const status = document.approvedRevisionId ? ("approved" as const) : ("rejected" as const);
      yield* moveStatus(document, status);
      yield* endReview(document.id, revisionId);
      yield* query((db) => db.update(revisions).set({ state: "rejected" }).where(eq(revisions.id, revisionId)));

      let threadId: string | null = null;
      if (note) {
        const [thread] = yield* query((db) =>
          db
            .insert(commentThreads)
            .values({ documentId: document.id, revisionId, part: null, sectionKey: null, authorId: actor.memberId })
            .returning({ id: commentThreads.id }),
        );
        threadId = thread!.id;
        yield* query((db) => db.insert(comments).values({ threadId: thread!.id, authorId: actor.memberId, viaAgent: false, clientName: null, body: note }));
      }
      yield* record(actor, document.id, "rejected", note);
      yield* notify(actor, [document.ownerId], { kind: "rejected", documentId: document.id, threadId });
      return { id: document.id, status, threadId };
    }),
  );
```

**Step 4: Run the tests**

Run: `pnpm --filter @specline/core exec vitest run src/moves.test.ts`
Expected: PASS.

**Step 5: Commit**

Message: `Let the owner or an admin reject a spec`

---

### Task 5: Reopen

**Files:**
- Modify: `packages/core/src/documents.ts`
- Test: `packages/core/src/moves.test.ts`

**Step 1: Write the failing tests**

Add `reopenDocument` to the import and append:

```ts
describe("reopenDocument", () => {
  it("brings a rejected document back to in progress and tells the owner", async () => {
    const id = await draft("Reopened");
    await db.run(rejectDocument(ilse, id));
    expect((await db.run(reopenDocument(tomas, id))).status).toBe("in_progress");

    const view = await latest(ilse, id);
    expect(view.document.status).toBe("in_progress");
    expect(view.revision.state).toBe("draft");
    expect(view.moves).toEqual(["request_review", "reject"]);
    const inbox = await db.run(listNotifications(ilse));
    expect(inbox.notifications[0]).toMatchObject({ kind: "reopened", document: { id } });
  });

  it("refuses a document that is not rejected, bystanders and agents", async () => {
    const live = await draft("Never rejected");
    expect((await outcome(reopenDocument(ilse, live))).error?._tag).toBe("WrongStatus");
    const id = await draft("Guarded reopen");
    await db.run(rejectDocument(ilse, id));
    expect((await outcome(reopenDocument(mira, id))).error?._tag).toBe("NotAllowed");
    expect((await outcome(reopenDocument(ilseAgent, id))).error?._tag).toBe("NotAllowed");
  });
});
```

**Step 2: Run them to see them fail**

Run: `pnpm --filter @specline/core exec vitest run src/moves.test.ts -t "reopenDocument"`
Expected: FAIL, `reopenDocument` is not exported.

**Step 3: Implement**

After `rejectDocument`:

```ts
/** Takes a rejected document up again, back to In progress. The owner or an admin; people only. */
export const reopenDocument = (actor: Actor, idOrSlug: string) =>
  transaction(
    Effect.gen(function* () {
      const document = yield* findDocument(idOrSlug);
      yield* managerOnly(actor, document, "reopen a document");
      if (document.status !== "rejected") {
        return yield* new WrongStatus({ status: document.status, reason: "This document is not rejected." });
      }
      yield* moveStatus(document, "in_progress");
      yield* query((db) => db.update(revisions).set({ state: "draft" }).where(eq(revisions.id, document.latestRevisionId!)));
      yield* record(actor, document.id, "reopened");
      yield* notify(actor, [document.ownerId], { kind: "reopened", documentId: document.id });
      return { id: document.id, status: "in_progress" as const };
    }),
  );
```

**Step 4: Run the whole core suite**

Run: `pnpm --filter @specline/core test && pnpm typecheck`
Expected: PASS.

**Step 5: Commit**

Message: `Let the owner or an admin reopen a rejected spec`

---

### Task 6: HTTP endpoints

**Files:**
- Modify: `packages/contract/src/api.ts`
- Modify: `apps/api/src/worker.ts` (imports near line 7, the `documents` group near line 155)
- Modify: `apps/api/src/mcp.ts` (`request_review` description, near line 235)
- Test: `packages/contract/src/api.test.ts` (read it first; add the two endpoints wherever it lists or checks endpoints)

**Step 1: Define the endpoints**

In `packages/contract/src/api.ts`, after `Decide`:

```ts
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
```

Add both to `DocumentsGroup`: `...add(Decide).add(RequestReview).add(MoveDocument).add(ListAgents)`.

**Step 2: Handle them in the Worker**

In `apps/api/src/worker.ts`, add `rejectDocument`, `reopenDocument`, `requestReview` and `withdrawReview` to the import from `@specline/core`. In the `documents` group, after the `decide` handler:

```ts
        .handle("requestReview", ({ params, payload }) =>
          asMember((actor) => requestReview(actor, params.id, payload.reviewers).pipe(Effect.map(({ status }) => ({ status })))),
        )
        .handle("move", ({ params, payload }) =>
          asMember((actor) =>
            (payload.move === "withdraw"
              ? withdrawReview(actor, params.id)
              : payload.move === "reject"
                ? rejectDocument(actor, params.id, payload.reason)
                : reopenDocument(actor, params.id)
            ).pipe(Effect.map(({ status }) => ({ status }))),
          ),
        )
```

If TypeScript cannot unify the three branches, write the handler as an `Effect.gen` with `if`/`return yield*` per move.

**Step 3: Tell agents the new rule**

In `apps/api/src/mcp.ts`, extend the `request_review` description with: "Only works on documents the person you work for owns, or when they are an admin. A rejected document has to be reopened by a person first."

**Step 4: Check**

Run: `pnpm --filter @specline/contract test && pnpm typecheck`
Expected: PASS.

Then, with Postgres up and `pnpm dev` running, run `bun scripts/mcp-smoke.ts`.
Expected: it finishes as before (the demo user owns the spec it creates and asks review of).

**Step 5: Commit**

Message: `Add HTTP endpoints for requesting review and moving a spec's state`

---

### Task 7: The status menu and its dialogs

**Files:**
- Modify: `packages/ui/src/spec/SpecPage.tsx`
- Modify: `packages/ui/src/index.ts` (line 18, the SpecPage exports)
- Modify: `packages/ui/src/styles/app.css`

Read `ReviewBanner` in `SpecPage.tsx` (its "Request changes" dialog is the pattern for a dialog with a form) and `packages/ui/src/app/Menu.tsx` first. Keep it minimal: no new rows, tiles or labels on the spec page; the pill itself is the control.

**Step 1: Add the menu**

In `packages/ui/src/spec/SpecPage.tsx`, import `Menu` from `"../app/Menu"` and `STATUS_LABEL` from `"../app/primitives"`, then add above `PartsRow`:

```tsx
export type SpecMove = "request_review" | "withdraw" | "reject" | "reopen";

const MOVE_LABEL: Record<SpecMove, string> = {
  request_review: "Request review…",
  withdraw: "Withdraw from review",
  reject: "Reject…",
  reopen: "Reopen",
};

/** The status pill. For someone who may change the spec's state it opens a menu of the moves that fit now. */
export function StatusMenu({ status, title, moves, onMove }: { status: DocStatus; title?: string; moves: ReadonlyArray<SpecMove>; onMove: (move: SpecMove) => void }) {
  if (!moves.length) return <StatusPill status={status} title={title} />;
  return (
    <Menu
      className="status-menu"
      label={`Status: ${STATUS_LABEL[status]}. Change`}
      button={
        <>
          <StatusPill status={status} title={title} />
          <svg className="status-caret" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" /></svg>
        </>
      }
    >
      {moves.map((move) => (
        <button key={move} type="button" role="menuitem" onClick={() => onMove(move)}>
          {MOVE_LABEL[move]}
        </button>
      ))}
    </Menu>
  );
}
```

Give `PartsRow` two optional props, `moves?: ReadonlyArray<SpecMove>` and `onMove?: (move: SpecMove) => void`, and replace its `<StatusPill ... />` with:

```tsx
      <StatusMenu status={status} title={statusTitle} moves={moves ?? []} onMove={onMove ?? (() => {})} />
```

**Step 2: Add the two dialogs**

Below `ReviewBanner`:

```tsx
/** Asks who should review the spec. Mount it only while it is open, so it starts empty each time. */
export function RequestReviewDialog({ people, busy, error, onClose, onSubmit }: { people: ReadonlyArray<{ id: string; name: string }>; busy?: boolean; error?: string | null; onClose: () => void; onSubmit: (reviewers: string[]) => void }) {
  const [picked, setPicked] = useState<ReadonlyArray<string>>([]);
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id]);
  return (
    <Dialog open onClose={onClose} title="Request review">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit([...picked]);
        }}
      >
        <fieldset className="choices">
          <legend>Who should review it?</legend>
          {people.map((p) => (
            <label key={p.id}>
              <input type="checkbox" checked={picked.includes(p.id)} onChange={() => toggle(p.id)} /> {p.name}
            </label>
          ))}
        </fieldset>
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        <div className="actions dialog-actions">
          <Button variant="fill" type="submit" disabled={busy || picked.length === 0}>{busy ? "Sending…" : "Request review"}</Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Asks for an optional reason before rejecting. Mount it only while it is open. */
export function RejectDialog({ busy, error, onClose, onSubmit }: { busy?: boolean; error?: string | null; onClose: () => void; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <Dialog open onClose={onClose} title="Reject this spec?">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(reason.trim());
        }}
      >
        <p className="dialog-text">It is marked as not going ahead. You can reopen it later.</p>
        <Field label="Why" hint="Optional. Shown as a comment on the spec.">
          <textarea className="input" rows={3} maxLength={10000} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        <div className="actions dialog-actions">
          <Button variant="danger" type="submit" disabled={busy}>{busy ? "Rejecting…" : "Reject"}</Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Dialog>
  );
}
```

Match the class names and the button order to what `ReviewBanner`'s dialog actually uses; if they differ from the above, follow `ReviewBanner`.

**Step 3: Export**

In `packages/ui/src/index.ts`, add `RejectDialog`, `RequestReviewDialog`, `type SpecMove` and `StatusMenu` to the `./spec/SpecPage` export.

**Step 4: Style**

Read the existing `.menu-button` rule in `packages/ui/src/styles/app.css` (it was written for the avatar and the bell). After the `.menu-list` rules add, adjusting only what that rule makes necessary:

```css
.status-menu .menu-button { display: inline-flex; align-items: center; gap: 6px; padding: 0; border: 0; background: none; cursor: pointer; border-radius: 999px; }
.status-menu .menu-button:focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; }
.status-caret { width: 12px; height: 12px; fill: none; stroke: var(--grey); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.choices { border: 0; margin: 0; padding: 0; display: grid; gap: 8px; }
.choices legend { padding: 0; margin-bottom: 8px; font-weight: 700; }
.choices label { display: flex; align-items: center; gap: 10px; cursor: pointer; }
```

**Step 5: Check**

Run: `pnpm --filter @specline/ui test && pnpm typecheck`
Expected: PASS.

**Step 6: Commit**

Message: `Add the status menu and its dialogs to the spec page parts`

---

### Task 8: Wire the spec page

**Files:**
- Modify: `apps/web/src/pages/Spec.tsx`

This file has an uncommitted change from other work. Leave that hunk alone and do not commit it.

**Step 1: Add a component that owns the moves**

In `apps/web/src/pages/Spec.tsx`: add `PartsRow`'s new siblings `RejectDialog`, `RequestReviewDialog` and `type SpecMove` to the `@specline/ui` import, and `useTeam` to the `../documents` import. Above `Spec`, add:

```tsx
/** The parts row, with the status pill as a menu for whoever may change the spec's state. */
function Parts({ view, parts, part, onSelect }: { view: DocumentView; parts: ReadonlyArray<Part>; part: Part; onSelect: (part: Part) => void }) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<"request_review" | "reject" | null>(null);
  const team = useTeam();
  const id = view.document.id;
  // Refetch whatever happened: after a refusal the page may be showing a state that is gone.
  const settled = { onSettled: () => queryClient.invalidateQueries() };
  const request = useMutation({
    mutationFn: (reviewers: string[]) => call((api) => api.documents.requestReview({ params: { id }, payload: { reviewers } })),
    onSuccess: () => setAsking(null),
    ...settled,
  });
  const move = useMutation({
    mutationFn: (payload: { move: "withdraw" | "reject" | "reopen"; reason?: string }) => call((api) => api.documents.move({ params: { id }, payload })),
    onSuccess: () => setAsking(null),
    ...settled,
  });
  const close = () => {
    request.reset();
    move.reset();
    setAsking(null);
  };
  const onMove = (m: SpecMove) => {
    move.reset();
    if (m === "request_review" || m === "reject") setAsking(m);
    else move.mutate({ move: m });
  };
  return (
    <>
      <PartsRow
        parts={parts.map((p) => ({ key: p, label: PART_LABEL[p] }))}
        selected={part}
        onSelect={onSelect}
        status={view.document.status}
        statusTitle={`Revision ${view.revision.number}: ${STATUS_LABEL[view.document.status].toLowerCase()}`}
        moves={view.moves}
        onMove={onMove}
      />
      {asking === null && move.error ? <p className="error-text" role="alert">{move.error.message}</p> : null}
      {asking === "request_review" ? (
        <RequestReviewDialog people={team.data ?? []} busy={request.isPending} error={request.error?.message ?? team.error?.message} onClose={close} onSubmit={(reviewers) => request.mutate(reviewers)} />
      ) : null}
      {asking === "reject" ? (
        <RejectDialog busy={move.isPending} error={move.error?.message} onClose={close} onSubmit={(reason) => move.mutate({ move: "reject", ...(reason ? { reason } : {}) })} />
      ) : null}
    </>
  );
}
```

In `Spec`, replace the `<PartsRow ... />` element with:

```tsx
        <Parts view={v} parts={parts} part={part} onSelect={(p) => go({ part: p, section: undefined })} />
```

If `PartsRow` or `STATUS_LABEL` are then unused in `Spec` itself they are still used by `Parts`; remove only imports TypeScript reports as unused.

**Step 2: Typecheck**

Run: `pnpm typecheck`
Expected: PASS.

**Step 3: Check it in the browser**

Needs Postgres up, `DEMO_SIGN_IN=true` in `.env`, the Worker (`pnpm dev`) and the web dev server (launch configuration `web`, http://localhost:5173). Sign in as the demo user and open a spec the demo user owns (run `bun scripts/mcp-smoke.ts` if there is none). Confirm each of these, and that the browser console stays free of errors:

1. A draft: the pill has a caret; the menu offers "Request review…" and "Reject…". Arrow keys move, Escape closes and returns focus to the pill.
2. Request review, picking yourself: the pill reads In review, the review banner appears, the bell does not count your own request.
3. Withdraw from review: the pill reads In progress and the banner is gone.
4. Reject with a reason: the pill reads Rejected and the reason shows as a comment "On the whole spec".
5. Reopen: back to In progress.
6. Request review, approve: the pill reads Approved and has no caret.
7. At phone width (375px) the parts row and the menu still fit.

Take a screenshot of the open menu for the report.

**Step 4: Commit**

Commit only this task's hunks in `Spec.tsx`.
Message: `Change a spec's state from its status pill`

---

### Task 9: Words and the last check

**Files:**
- Modify: `README.md` ("Connect an agent" paragraph)
- Modify: `packages/contract/src/guide.ts` (only if it describes requesting review; read it)

**Step 1: README**

In the paragraph that starts "The first time it uses specline", after "cannot approve, request changes or delete", add: "It can ask for a review of your own specs (of any spec, if you are an admin). Withdrawing a review, rejecting and reopening are done by people, from the status pill on the spec page."

**Step 2: Guide**

If `packages/contract/src/guide.ts` tells agents how to ask for review, add one sentence: a rejected spec has to be reopened by a person before it can go to review. Run `pnpm --filter @specline/contract test` afterwards; the guide has tests.

**Step 3: Everything once more**

Run: `pnpm test && pnpm typecheck`
Expected: PASS.

**Step 4: Commit**

Message: `Say who can change a spec's state`

---

## Not in this plan

- Choosing how many approvals a spec needs (`REQUIRED_APPROVALS` stays 1).
- Changing reviewers while a review runs: withdraw and ask again.
- Showing the history of state changes on the spec page; the events are recorded for later.
- Changing state from the specs list or the dashboard.
