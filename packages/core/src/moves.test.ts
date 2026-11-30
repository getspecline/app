import type { Actor } from "@specline/contract";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import { createDocument, decide, getDocument, requestReview, submitRevision, withdrawReview } from "./documents.ts";
import { addMember } from "./members.ts";
import { listNotifications } from "./notifications.ts";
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
    expect((await db.run(requestReview(tomas, id, [mira.memberId]))).status).toBe("in_review");
  });
});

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
