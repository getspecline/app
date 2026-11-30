import type { Actor } from "@specline/contract";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { Client } from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { listThreads } from "./comments.ts";
import { createDocument, decide, getDocument, rejectDocument, reopenDocument, requestReview, submitRevision, withdrawReview } from "./documents.ts";
import { addMember } from "./members.ts";
import { listNotifications, markNotificationRead } from "./notifications.ts";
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

describe("requestReview", () => {
  it("is for the owner and admins only", async () => {
    const id = await draft("Who may ask for review");
    expect((await outcome(requestReview(mira, id, [tomas.memberId]))).error?._tag).toBe("NotAllowed");
    expect((await outcome(requestReview({ ...mira, viaAgent: true, clientName: "Cursor" }, id, [tomas.memberId]))).error?._tag).toBe("NotAllowed");
    expect((await db.run(requestReview(tomas, id, [mira.memberId]))).status).toBe("in_review");
  });

  it("asks a reviewer who already decided again on the same revision", async () => {
    const id = await inReview("Asked twice");
    await db.run(decide(tomas, id, "changes_requested", "Say who approves."));
    await db.run(requestReview(ilse, id, [tomas.memberId]));

    const view = await latest(tomas, id);
    expect(view.document.waitingForMe).toBe(true);
    expect(view.reviews).toEqual([expect.objectContaining({ decision: "pending", reason: null, decidedAt: null })]);
    expect((await db.run(decide(tomas, id, "approved"))).status).toBe("approved");
  });
});

describe("two moves at once", () => {
  it("makes the second wait for the first and then see what it did", async () => {
    const id = await inReview("Decided while withdrawn");
    // Someone takes the document out of review and has not committed yet.
    const other = new Client({ connectionString: db.url });
    await other.connect();
    try {
      await other.query("begin");
      await other.query("update documents set status = 'in_progress' where id = $1", [id]);
      const decided = outcome(decide(tomas, id, "approved"));
      // Until the decision waits for the row, committing proves nothing.
      for (let tries = 0; ; tries++) {
        if (tries > 500) throw new Error("The decision never waited for the document row.");
        const { rows } = await other.query("select 1 from pg_locks where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))");
        if (rows.length > 0) break;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      await other.query("commit");
      expect((await decided).error?._tag).toBe("WrongStatus");
    } finally {
      await other.end();
    }
    expect((await latest(tomas, id)).document.status).toBe("in_progress");
  });
});

describe("withdrawReview", () => {
  it("takes a document out of review and clears what the reviewers were asked", async () => {
    const id = await inReview("Withdrawn");
    expect((await db.run(withdrawReview(ilse, id))).status).toBe("in_progress");

    const view = await latest(tomas, id);
    expect(view.document.status).toBe("in_progress");
    expect(view.revision.state).toBe("draft");
    expect(view.reviews).toEqual([]);
    const inbox = await db.run(listNotifications(tomas));
    expect(inbox.notifications.filter((n) => n.document.id === id)).toEqual([]);
  });

  it("leaves a proposal on an approved document a proposal", async () => {
    const id = await inReview("Withdrawn proposal");
    await db.run(decide(tomas, id, "approved"));
    await db.run(submitRevision(ilse, id, spec("Withdrawn proposal")));
    await db.run(requestReview(ilse, id, [tomas.memberId]));
    await db.run(withdrawReview(ilse, id));

    const view = await latest(ilse, id);
    expect(view.document.status).toBe("in_progress");
    expect(view.approvedRevisionNumber).toBe(1);
    expect(view.revision).toMatchObject({ number: 2, state: "proposed" });
  });

  it("keeps a request the reviewer already read", async () => {
    const id = await inReview("Withdrawn after reading");
    const asked = (await db.run(listNotifications(tomas))).notifications.find((n) => n.document.id === id)!;
    await db.run(markNotificationRead(tomas, asked.id));
    await db.run(withdrawReview(ilse, id));

    const inbox = await db.run(listNotifications(tomas));
    expect(inbox.notifications.filter((n) => n.document.id === id)).toEqual([expect.objectContaining({ id: asked.id, kind: "review_requested" })]);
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

  it("refuses a reason longer than a comment may be", async () => {
    const id = await draft("Rejected at length");
    expect((await outcome(rejectDocument(ilse, id, "x".repeat(10_001)))).error?._tag).toBe("InvalidInput");
    expect((await db.run(rejectDocument(ilse, id, "x".repeat(10_000)))).status).toBe("rejected");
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
    const inbox = await db.run(listNotifications(tomas));
    expect(inbox.notifications.filter((n) => n.document.id === id)).toEqual([]);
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

    // A rejected proposal does not go back to review; a new revision does.
    expect(view.moves).toEqual([]);
    expect((await outcome(requestReview(ilseAgent, id, [tomas.memberId]))).error?._tag).toBe("WrongStatus");
    await db.run(submitRevision(ilse, id, spec("Rejected proposal")));
    expect((await latest(ilse, id)).moves).toEqual(["request_review"]);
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
