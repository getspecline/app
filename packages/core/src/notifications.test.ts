import { type Actor, mentionToken } from "@specline/contract";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { listThreads, reply, setResolved, startThread } from "./comments.ts";
import { schema } from "./db/index.ts";
import { query } from "./db/index.ts";
import { createDocument, decide, requestReview, submitRevision } from "./documents.ts";
import { addMember, removeMember } from "./members.ts";
import { listNotifications, markAllNotificationsRead, markNotificationRead } from "./notifications.ts";
import { testDatabase } from "./test/db.ts";

const db = await testDatabase();

let ilse: Actor;
let ilseAgent: Actor;
let tomas: Actor;
let tomasAgent: Actor;
let ana: Actor;

const spec = (title: string, behaviour = "Held until a second person approves.") => `---
title: ${title}
---

# Overview
A company sets a limit.

# Behaviour
${behaviour}
`;

const inbox = (actor: Actor) => db.run(listNotifications(actor));
const kinds = async (actor: Actor) => (await inbox(actor)).notifications.map((n) => n.kind);

beforeAll(async () => {
  const [a, b, c] = await db.run(
    Effect.all([
      addMember({ email: "ilse@frontyr.example", name: "Ilse Brandt", role: "member" }),
      addMember({ email: "tomas@frontyr.example", name: "Tomás Reyes", role: "admin" }),
      addMember({ email: "ana@frontyr.example", name: "Ana Silva", role: "member" }),
    ]),
  );
  ilse = { memberId: a.id, name: a.name, role: "member", viaAgent: false, clientName: null };
  ilseAgent = { ...ilse, viaAgent: true, clientName: "Claude Code" };
  tomas = { memberId: b.id, name: b.name, role: "admin", viaAgent: false, clientName: null };
  tomasAgent = { ...tomas, viaAgent: true, clientName: "Cursor" };
  ana = { memberId: c.id, name: c.name, role: "member", viaAgent: false, clientName: null };
});

// Each test starts from an empty inbox for everyone.
beforeEach(async () => {
  await db.run(query((db) => db.delete(schema.notifications)));
});

describe("reviews", () => {
  it("tells each reviewer a spec waits for them, but not whoever asked", async () => {
    const doc = await db.run(createDocument(ilseAgent, spec("Review asks")));
    await db.run(requestReview(ilseAgent, doc.slug, ["ana@frontyr.example", "ilse@frontyr.example"]));

    const [n] = (await inbox(ana)).notifications;
    expect(n).toMatchObject({
      kind: "review_requested",
      document: { id: doc.id, slug: doc.slug, title: "Review asks" },
      threadId: null,
      actor: { id: ilse.memberId, name: "Ilse Brandt" },
      viaAgent: true,
      clientName: "Claude Code",
      readAt: null,
    });
    // Ilse's own agent asked; that is her own action.
    expect(await kinds(ilse)).toEqual([]);
  });

  it("asks nobody when an agent requests review from the person it works for", async () => {
    const doc = await db.run(createDocument(ilseAgent, spec("Self review")));
    await db.run(requestReview(ilseAgent, doc.slug, []));
    expect(await kinds(ilse)).toEqual([]);
  });

  it("tells reviewers again when a new revision is submitted for review", async () => {
    const doc = await db.run(createDocument(ilse, spec("Second round")));
    await db.run(requestReview(ilse, doc.slug, ["ana@frontyr.example"]));
    await db.run(decide(ana, doc.slug, "changes_requested", "Tighten it."));
    await db.run(submitRevision(ilseAgent, doc.slug, spec("Second round", "Held until Ana approves.")));
    await db.run(requestReview(ilseAgent, doc.slug, ["ana@frontyr.example"]));
    expect(await kinds(ana)).toEqual(["review_requested", "review_requested"]);
  });

  it("tells the owner their spec was approved", async () => {
    const doc = await db.run(createDocument(ilse, spec("To approve")));
    await db.run(requestReview(ilse, doc.slug, ["tomas@frontyr.example"]));
    await db.run(decide(tomas, doc.slug, "approved"));
    const [n] = (await inbox(ilse)).notifications;
    expect(n).toMatchObject({ kind: "approved", actor: { name: "Tomás Reyes" }, viaAgent: false, clientName: null, threadId: null });
  });

  it("tells the owner changes were requested, pointing at the reviewer's note", async () => {
    const doc = await db.run(createDocument(ilse, spec("To rework")));
    await db.run(requestReview(ilse, doc.slug, ["tomas@frontyr.example"]));
    const { threadId } = await db.run(decide(tomas, doc.slug, "changes_requested", "Split the limits out."));
    // One notification for the decision; the note's thread does not add a second one.
    expect((await inbox(ilse)).notifications).toEqual([expect.objectContaining({ kind: "changes_requested", threadId })]);
  });

  it("does not tell an owner who reviews their own spec", async () => {
    const doc = await db.run(createDocument(ilseAgent, spec("Own review")));
    await db.run(requestReview(ilseAgent, doc.slug, []));
    await db.run(decide(ilse, doc.slug, "approved"));
    expect(await kinds(ilse)).toEqual([]);
  });
});

describe("comments", () => {
  let slug: string;
  beforeAll(async () => {
    slug = (await db.run(createDocument(ilse, spec("Comment flow")))).slug;
  });

  it("tells the owner when someone else starts a thread, including another person's agent", async () => {
    const byAna = await db.run(startThread(ana, slug, { part: "design", section: "overview", body: "Which limit?" }));
    const byAgent = await db.run(startThread(tomasAgent, slug, { part: "design", section: "behaviour", body: "Which person?" }));
    const list = (await inbox(ilse)).notifications;
    expect(list.map((n) => [n.kind, n.threadId, n.commentId])).toEqual([
      ["thread_started", byAgent.id, byAgent.comments[0]!.id],
      ["thread_started", byAna.id, byAna.comments[0]!.id],
    ]);
    expect(list[0]).toMatchObject({ actor: { name: "Tomás Reyes" }, viaAgent: true, clientName: "Cursor" });
  });

  it("does not tell the owner about their own threads or their own agent's", async () => {
    await db.run(startThread(ilse, slug, { part: "design", section: "overview", body: "Note to self." }));
    await db.run(startThread(ilseAgent, slug, { part: "design", section: "overview", body: "I will expand this." }));
    expect(await kinds(ilse)).toEqual([]);
  });

  it("tells whoever started or replied in a thread about a new reply, but not the replier", async () => {
    const thread = await db.run(startThread(ana, slug, { part: "design", section: "behaviour", body: "Who approves?" }));
    await db.run(reply(tomas, thread.id, "A second admin."));
    await db.run(query((db) => db.delete(schema.notifications)));

    const answer = await db.run(reply(ilseAgent, thread.id, "Any admin but the requester."));
    expect((await inbox(ana)).notifications).toEqual([
      expect.objectContaining({ kind: "replied", threadId: thread.id, commentId: answer.id, viaAgent: true, clientName: "Claude Code" }),
    ]);
    expect(await kinds(tomas)).toEqual(["replied"]);
    // The owner had not taken part in the thread before, and the reply is her own agent's anyway.
    expect(await kinds(ilse)).toEqual([]);
  });

  it("tells whoever started a thread when someone else resolves it, and nobody when they resolve it themselves", async () => {
    const thread = await db.run(startThread(ana, slug, { part: "design", section: "overview", body: "Fix the typo." }));
    await db.run(setResolved(ilse, thread.id, true));
    expect((await inbox(ana)).notifications).toEqual([expect.objectContaining({ kind: "resolved", threadId: thread.id, actor: expect.objectContaining({ name: "Ilse Brandt" }) })]);

    // Reopening and resolving again by the author tells nobody.
    await db.run(setResolved(ana, thread.id, false));
    await db.run(setResolved(ana, thread.id, true));
    expect(await kinds(ana)).toEqual(["resolved"]);
    expect(await kinds(ilse)).toEqual(["thread_started"]);
  });

  it("tells removed members nothing", async () => {
    const gone = await db.run(addMember({ email: "gone@frontyr.example", name: "Gone Person", role: "member" }));
    const goneActor: Actor = { memberId: gone.id, name: gone.name, role: "member", viaAgent: false, clientName: null };
    const thread = await db.run(startThread(goneActor, slug, { part: "design", section: "overview", body: "Before I leave." }));
    await db.run(removeMember(tomas, gone.id));
    await db.run(reply(ana, thread.id, "Noted."));
    await db.run(setResolved(ilse, thread.id, true));
    expect(await kinds(goneActor)).toEqual([]);
  });
});

describe("reading and marking", () => {
  it("lists newest first with the unread count, and marks one or all read", async () => {
    const slug = (await db.run(createDocument(ilse, spec("Inbox")))).slug;
    for (const body of ["One", "Two", "Three"]) await db.run(startThread(ana, slug, { part: "design", section: "overview", body }));

    const before = await inbox(ilse);
    expect(before.unread).toBe(3);
    expect(before.notifications).toHaveLength(3);
    const [newest, , oldest] = before.notifications;
    expect(newest!.createdAt >= oldest!.createdAt).toBe(true);

    expect(await db.run(markNotificationRead(ilse, oldest!.id))).toEqual({ unread: 2 });
    const after = await inbox(ilse);
    expect(after.notifications.find((n) => n.id === oldest!.id)!.readAt).not.toBeNull();

    expect(await db.run(markAllNotificationsRead(ilse))).toEqual({ unread: 0 });
    expect((await inbox(ilse)).notifications.every((n) => n.readAt !== null)).toBe(true);
  });

  it("does not let anyone mark someone else's notification", async () => {
    const slug = (await db.run(createDocument(ilse, spec("Private inbox")))).slug;
    await db.run(startThread(ana, slug, { part: "design", section: "overview", body: "Hello" }));
    const [n] = (await inbox(ilse)).notifications;
    const exit = await db.exit(markNotificationRead(ana, n!.id));
    expect(Exit.isFailure(exit)).toBe(true);
    expect((await inbox(ilse)).unread).toBe(1);
  });

  it("keeps at most 50, but counts every unread one", async () => {
    const slug = (await db.run(createDocument(ilse, spec("Busy")))).slug;
    const thread = await db.run(startThread(ilse, slug, { part: "design", section: "overview", body: "Start" }));
    await db.run(query((db) => db.delete(schema.notifications)));
    for (let i = 0; i < 55; i++) await db.run(reply(ana, thread.id, `Reply ${i}`));
    const list = await inbox(ilse);
    expect(list.notifications).toHaveLength(50);
    expect(list.unread).toBe(55);
  });
});

/** The tag of the error an exit failed with. */
const failure = (exit: Exit.Exit<unknown, unknown>) => {
  if (Exit.isSuccess(exit)) return undefined;
  const reason = exit.cause.reasons.find((r) => r._tag === "Fail");
  return reason && "error" in reason ? (reason.error as { _tag: string })._tag : undefined;
};

describe("mentions", () => {
  const at = (actor: Actor) => mentionToken(actor.memberId);

  it("tells whoever a new comment mentions, once, instead of the comment notice", async () => {
    const doc = await db.run(createDocument(ilse, spec("Mentioned in a comment")));
    const thread = await db.run(startThread(tomas, doc.slug, { part: "design", section: "overview", body: `${at(ilse)} ${at(ana)} is this per day?` }));

    // Ilse owns the spec: she hears of the mention, not also of the comment.
    expect(await kinds(ilse)).toEqual(["mentioned"]);
    expect((await inbox(ana)).notifications).toEqual([
      expect.objectContaining({ kind: "mentioned", threadId: thread.id, commentId: thread.comments[0]!.id, actor: { id: tomas.memberId, name: tomas.name } }),
    ]);
    expect(await kinds(tomas)).toEqual([]);
  });

  it("tells whoever a reply mentions, once, instead of the reply notice", async () => {
    const doc = await db.run(createDocument(ilse, spec("Mentioned in a reply")));
    const thread = await db.run(startThread(tomas, doc.slug, { part: "design", section: "overview", body: "Is this per day?" }));
    await db.run(query((db) => db.delete(schema.notifications)));

    // Tomás started the thread, so a reply reaches him anyway; mentioned, he hears once.
    await db.run(reply(ana, thread.id, `${at(tomas)} ${at(ilse)} per day.`));
    expect(await kinds(tomas)).toEqual(["mentioned"]);
    expect(await kinds(ilse)).toEqual(["mentioned"]);

    await db.run(query((db) => db.delete(schema.notifications)));
    await db.run(reply(ana, thread.id, "And per account."));
    expect(await kinds(tomas)).toEqual(["replied"]);
    expect(await kinds(ilse)).toEqual([]);
  });

  it("says nothing to a person who mentions themselves", async () => {
    const doc = await db.run(createDocument(ilse, spec("Mentioned myself")));
    await db.run(startThread(tomas, doc.slug, { part: "design", section: "overview", body: `${at(tomas)} note to self.` }));
    expect(await kinds(tomas)).toEqual([]);
  });

  it("tells the person an agent works for when their agent mentions them, in a comment and in a reply", async () => {
    const doc = await db.run(createDocument(ilse, spec("Mentioned by my agent")));
    const thread = await db.run(startThread(tomasAgent, doc.slug, { part: "design", section: "overview", body: `${at(tomas)} ${at(ana)} which limit applies?` }));
    expect((await inbox(tomas)).notifications).toEqual([
      expect.objectContaining({ kind: "mentioned", threadId: thread.id, viaAgent: true, clientName: "Cursor", actor: { id: tomas.memberId, name: tomas.name } }),
    ]);
    expect((await inbox(ana)).notifications[0]).toMatchObject({ kind: "mentioned", viaAgent: true, clientName: "Cursor" });

    await db.run(query((db) => db.delete(schema.notifications)));
    await db.run(reply(tomasAgent, thread.id, `${at(tomas)} still open.`));
    expect(await kinds(tomas)).toEqual(["mentioned"]);

    // Without a mention, an agent's own comments still tell its person nothing.
    await db.run(query((db) => db.delete(schema.notifications)));
    await db.run(reply(tomasAgent, thread.id, "Revised."));
    expect(await kinds(tomas)).toEqual([]);
  });

  it("refuses a mention of nobody, or of someone removed, and writes nothing", async () => {
    const doc = await db.run(createDocument(ilse, spec("Mentioned nobody")));
    const nobody = "00000000-0000-4000-8000-000000000000";
    const refused = await db.exit(startThread(tomas, doc.slug, { part: "design", section: "overview", body: `${mentionToken(nobody)} hello` }));
    expect(failure(refused)).toBe("InvalidInput");
    expect(await db.run(listThreads(tomas, doc.slug, { revision: "latest" }))).toEqual([]);

    const gone = await db.run(addMember({ email: "left@frontyr.example", name: "Left Person", role: "member" }));
    await db.run(removeMember(tomas, gone.id));
    const thread = await db.run(startThread(tomas, doc.slug, { part: "design", section: "overview", body: "A thread." }));
    const again = await db.exit(reply(tomas, thread.id, `${mentionToken(gone.id)} hello`));
    expect(failure(again)).toBe("InvalidInput");
    expect((await db.run(listThreads(tomas, doc.slug, { revision: "latest" })))[0]!.comments).toHaveLength(1);
  });
});
