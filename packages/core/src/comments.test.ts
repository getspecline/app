import { type Actor, mentionToken } from "@specline/contract";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import { deleteComment, listThreads, reply, setResolved, startThread, toggleReaction } from "./comments.ts";
import { createDocument, decide, getDocument, listDocuments, requestReview, submitRevision } from "./documents.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();
let ws: { id: string; slug: string };

let ilse: Actor;
let ilseAgent: Actor;
let tomas: Actor;
let ana: Actor;
let slug: string;

const spec = (behaviour: string) => `---
title: Transfer approvals
---

# Overview
A company sets a **limit**. Transfers above it wait for approval.

# Behaviour
${behaviour}

<!-- implementation -->

# Data
One new approval record per held transfer.
`;

const outcome = async <A, E>(effect: Effect.Effect<A, E, any>) => {
  const exit = await db.exit(effect);
  if (Exit.isSuccess(exit)) return { ok: exit.value };
  const error = exit.cause.reasons.find((r) => r._tag === "Fail");
  return { error: error && "error" in error ? (error.error as { _tag: string; message: string }) : undefined };
};

const quote = (text: string) => ({ text, prefix: "", suffix: "" });

beforeAll(async () => {
  ws = await db.run(testWorkspace("comments"));
  const [a, b, c] = await db.run(
    Effect.all([
      testMember(ws.id, { email: "ilse@frontyr.example", name: "Ilse Brandt", role: "member" }),
      testMember(ws.id, { email: "tomas@frontyr.example", name: "Tomás Reyes", role: "admin" }),
      testMember(ws.id, { email: "ana@frontyr.example", name: "Ana Silva", role: "member" }),
    ]),
  );
  ilse = a;
  ilseAgent = { ...ilse, viaAgent: true, clientName: "Claude Code" };
  tomas = b;
  ana = c;
  slug = (await db.run(createDocument(ilse, spec("Held until a second person approves.")))).slug;
});

describe("startThread", () => {
  it("anchors a thread to a quote in a section of the revision it was written on", async () => {
    const thread = await db.run(
      startThread(ana, slug, { part: "design", section: "behaviour", quote: { text: "second person", prefix: "Held until a ", suffix: " approves." }, body: "Which person?" }),
    );
    expect(thread).toMatchObject({
      revisionNumber: 1,
      part: "design",
      section: "behaviour",
      sectionTitle: "Behaviour",
      quote: { text: "second person", prefix: "Held until a ", suffix: " approves." },
      outdated: false,
      resolved: null,
    });
    expect(thread.comments).toHaveLength(1);
    expect(thread.comments[0]).toMatchObject({ body: "Which person?", author: { name: "Ana Silva" }, viaAgent: false, mine: true, deleted: false });
  });

  it("comments on a whole section when there is no quote", async () => {
    const thread = await db.run(startThread(ana, slug, { part: "design", section: "overview", body: "Good overview." }));
    expect(thread.quote).toBeNull();
    expect(thread.outdated).toBe(false);
  });

  it("refuses a section the revision does not have, naming the ones it has", async () => {
    const result = await outcome(startThread(ana, slug, { part: "design", section: "nope", body: "?" }));
    expect(result.error?._tag).toBe("InvalidInput");
    expect(result.error?.message).toContain("overview, behaviour");
  });

  it("refuses an empty comment", async () => {
    const result = await outcome(startThread(ana, slug, { part: "design", section: "overview", body: "   " }));
    expect(result.error?._tag).toBe("InvalidInput");
  });

  it("records an agent's comment as the person it acts for, via agent, and fills in the quote's context", async () => {
    const thread = await db.run(startThread(ilseAgent, slug, { part: "design", section: "overview", quote: quote("sets a limit"), body: "Clarified." }));
    expect(thread.comments[0]).toMatchObject({ author: { name: "Ilse Brandt" }, viaAgent: true, clientName: "Claude Code" });
    expect(thread.quote).toEqual({ text: "sets a limit", prefix: "A company ", suffix: ". Transfers above it wait for ap" });
  });

  it("refuses an agent's quote that is not in the section, with a hint", async () => {
    const result = await outcome(startThread(ilseAgent, slug, { part: "design", section: "behaviour", quote: quote("three people"), body: "?" }));
    expect(result.error?._tag).toBe("InvalidInput");
    expect(result.error?.message).toContain("does not occur");
  });

  it("counts open threads on the document summary", async () => {
    const summary = (await db.run(listDocuments(ana))).find((d) => d.slug === slug)!;
    expect(summary.openThreads).toBe(3);
    expect((await db.run(getDocument(ana, slug))).document.openThreads).toBe(3);
  });

  it("starts a general thread on the whole document, with no section or quote", async () => {
    const thread = await db.run(startThread(ana, slug, { part: null, body: "Is this the right scope overall?" }));
    expect(thread.part).toBeNull();
    expect(thread.quote).toBeNull();
    expect(thread.outdated).toBe(false);
    const mixed = await outcome(startThread(ana, slug, { part: null, section: "overview", body: "?" }));
    expect(mixed.error?._tag).toBe("InvalidInput");
  });
});

describe("reply", () => {
  it("adds a reply to the thread, oldest first", async () => {
    const thread = await db.run(startThread(ana, slug, { part: "design", section: "overview", body: "First" }));
    await db.run(reply(ilseAgent, thread.id, "Addressed in revision 2."));
    const [listed] = (await db.run(listThreads(ana, slug))).filter((t) => t.id === thread.id);
    expect(listed!.comments.map((c) => c.body)).toEqual(["First", "Addressed in revision 2."]);
    expect(listed!.comments[1]).toMatchObject({ viaAgent: true, clientName: "Claude Code", mine: false });
  });

  it("refuses a thread that does not exist", async () => {
    const result = await outcome(reply(ana, "00000000-0000-0000-0000-000000000000", "Hi"));
    expect(result.error?._tag).toBe("NotFound");
  });
});

describe("setResolved", () => {
  it("lets the thread author, the document owner or an admin resolve, and anyone reopen", async () => {
    const thread = await db.run(startThread(ana, slug, { part: "design", section: "overview", body: "Resolve me" }));
    const zed = await db.run(testMember(ws.id, { email: "zed@frontyr.example", name: "Zed", role: "member" }));

    expect((await outcome(setResolved(zed, thread.id, true))).error?._tag).toBe("NotAllowed");
    for (const who of [ana, ilse, tomas]) {
      const done = await db.run(setResolved(who, thread.id, true));
      expect(done.resolved?.by.id).toBe(who.memberId);
      await db.run(setResolved(zed, thread.id, false));
    }
    const listed = (await db.run(listThreads(zed, slug))).find((t) => t.id === thread.id)!;
    expect(listed.resolved).toBeNull();
    expect(listed.canResolve).toBe(false);
  });

  it("does not let agents resolve or reopen", async () => {
    const thread = await db.run(startThread(ana, slug, { part: "design", section: "overview", body: "x" }));
    expect((await outcome(setResolved(ilseAgent, thread.id, true))).error?._tag).toBe("NotAllowed");
    expect((await outcome(setResolved(ilseAgent, thread.id, false))).error?._tag).toBe("NotAllowed");
  });

  it("lists only open threads when asked", async () => {
    const thread = await db.run(startThread(ana, slug, { part: "design", section: "overview", body: "closing" }));
    await db.run(setResolved(ana, thread.id, true));
    const open = await db.run(listThreads(ana, slug, { status: "open" }));
    expect(open.some((t) => t.id === thread.id)).toBe(false);
    expect(open.every((t) => t.resolved === null)).toBe(true);
  });
});

describe("toggleReaction", () => {
  it("adds and removes one reaction per member and emoji", async () => {
    const thread = await db.run(startThread(ana, slug, { part: "design", section: "overview", body: "React" }));
    const commentId = thread.comments[0]!.id;
    await db.run(toggleReaction(tomas, commentId, "👍"));
    const after = await db.run(toggleReaction(ilse, commentId, "👍"));
    expect(after.reactions).toEqual([{ emoji: "👍", people: [{ id: tomas.memberId, name: "Tomás Reyes" }, { id: ilse.memberId, name: "Ilse Brandt" }], mine: true }]);
    const removed = await db.run(toggleReaction(ilse, commentId, "👍"));
    expect(removed.reactions[0]).toMatchObject({ mine: false, people: [{ name: "Tomás Reyes" }] });
    const listed = (await db.run(listThreads(tomas, slug))).find((t) => t.id === thread.id)!;
    expect(listed.comments[0]!.reactions).toEqual([{ emoji: "👍", people: [{ id: tomas.memberId, name: "Tomás Reyes" }], mine: true }]);
  });

  it("does not let agents react", async () => {
    const thread = await db.run(startThread(ana, slug, { part: "design", section: "overview", body: "x" }));
    expect((await outcome(toggleReaction(ilseAgent, thread.comments[0]!.id, "👍"))).error?._tag).toBe("NotAllowed");
  });
});

describe("deleteComment", () => {
  it("deletes a thread whose only comment is deleted", async () => {
    const thread = await db.run(startThread(ana, slug, { part: "design", section: "overview", body: "Oops" }));
    expect(await db.run(deleteComment(ana, thread.comments[0]!.id))).toEqual({ threadDeleted: true });
    expect((await db.run(listThreads(ana, slug))).some((t) => t.id === thread.id)).toBe(false);
  });

  it("keeps a thread with replies and shows its first comment as deleted", async () => {
    const thread = await db.run(startThread(ana, slug, { part: "design", section: "overview", body: "Secret" }));
    const answer = await db.run(reply(tomas, thread.id, "Answer"));
    await db.run(toggleReaction(tomas, thread.comments[0]!.id, "👀"));
    expect(await db.run(deleteComment(ana, thread.comments[0]!.id))).toEqual({ threadDeleted: false });
    let listed = (await db.run(listThreads(ana, slug))).find((t) => t.id === thread.id)!;
    expect(listed.comments[0]).toMatchObject({ deleted: true, body: "", reactions: [] });

    // Once the last reply goes too, nothing is left to show.
    expect(await db.run(deleteComment(tomas, answer.id))).toEqual({ threadDeleted: true });
    listed = (await db.run(listThreads(ana, slug))).find((t) => t.id === thread.id)!;
    expect(listed).toBeUndefined();
  });

  it("only lets people delete their own comments, and never agents", async () => {
    const thread = await db.run(startThread(ilse, slug, { part: "design", section: "overview", body: "Mine" }));
    expect((await outcome(deleteComment(tomas, thread.comments[0]!.id))).error?._tag).toBe("NotAllowed");
    expect((await outcome(deleteComment(ilseAgent, thread.comments[0]!.id))).error?._tag).toBe("NotAllowed");
  });
});

describe("mentions", () => {
  it("lists the people a comment mentions, with their names, and none once it is deleted", async () => {
    const thread = await db.run(
      startThread(ana, slug, { part: "design", section: "overview", body: `${mentionToken(tomas.memberId)} and ${mentionToken(ana.memberId)}: agreed?` }),
    );
    expect(thread.comments[0]!.mentions).toEqual([
      { id: tomas.memberId, name: tomas.name },
      { id: ana.memberId, name: ana.name },
    ]);
    const answer = await db.run(reply(tomas, thread.id, "No mention here."));
    expect(answer.mentions).toEqual([]);

    await db.run(deleteComment(ana, thread.comments[0]!.id));
    const after = (await db.run(listThreads(ana, slug, { revision: "latest" }))).find((t) => t.id === thread.id)!;
    expect(after.comments[0]).toMatchObject({ deleted: true, mentions: [] });
  });
});

describe("threads across revisions", () => {
  it("flags a thread outdated when its quote or its section is gone from the revision read", async () => {
    const doc = await db.run(createDocument(ilse, spec("Held until a second person approves.\n\n# Limits\nUp to 10k.")));
    const kept = await db.run(startThread(ana, doc.slug, { part: "design", section: "overview", quote: quote("wait for approval"), body: "a" }));
    const changed = await db.run(startThread(ana, doc.slug, { part: "design", section: "behaviour", quote: quote("second person"), body: "b" }));
    const gone = await db.run(startThread(ana, doc.slug, { part: "design", section: "limits", body: "c" }));

    await db.run(submitRevision(ilse, doc.slug, spec("Held until two admins approve.")));
    const latest = await db.run(listThreads(ana, doc.slug, { revision: "latest" }));
    const flag = (id: string) => latest.find((t) => t.id === id)!;
    expect(flag(kept.id)).toMatchObject({ outdated: false, revisionNumber: 1, sectionTitle: "Overview" });
    expect(flag(changed.id)).toMatchObject({ outdated: true, sectionTitle: "Behaviour" });
    expect(flag(gone.id)).toMatchObject({ outdated: true, sectionTitle: null });

    // Read at the revision they were written on, none is outdated.
    const first = await db.run(listThreads(ana, doc.slug, { revision: 1 }));
    expect(first.every((t) => !t.outdated)).toBe(true);
  });

  it("starts a thread on the revision being read", async () => {
    const doc = await db.run(createDocument(ilse, spec("Old text.")));
    await db.run(submitRevision(ilse, doc.slug, spec("New text.")));
    const thread = await db.run(startThread(ana, doc.slug, { revision: 1, part: "design", section: "behaviour", quote: quote("Old text"), body: "x" }));
    expect(thread).toMatchObject({ revisionNumber: 1, outdated: false });
    const latest = await db.run(listThreads(ana, doc.slug, { revision: "latest" }));
    expect(latest.find((t) => t.id === thread.id)!.outdated).toBe(true);
  });
});

describe("requesting changes", () => {
  const inReview = async () => {
    const doc = await db.run(createDocument(ilse, spec("Held until a second person approves.")));
    await db.run(requestReview(ilse, doc.slug, ["ana@frontyr.example"]));
    return doc.slug;
  };

  it("needs a note when the reviewer left no open comments of their own on the revision", async () => {
    const doc = await inReview();
    // Someone else's comment, the reviewer's resolved one, or one their agent left, does not count.
    await db.run(startThread(tomas, doc, { part: "design", section: "overview", body: "Not Ana's" }));
    await db.run(startThread({ ...ana, viaAgent: true, clientName: "Claude Code" }, doc, { part: "design", section: "overview", body: "Ana's agent" }));
    const resolved = await db.run(startThread(ana, doc, { part: "design", section: "overview", body: "Fine now" }));
    await db.run(setResolved(ana, resolved.id, true));
    const result = await outcome(decide(ana, doc, "changes_requested", "  "));
    expect(result.error?._tag).toBe("InvalidInput");
  });

  it("needs no note when the reviewer has open comments on the revision, and then adds no thread", async () => {
    const doc = await inReview();
    await db.run(startThread(ana, doc, { part: "design", section: "behaviour", quote: quote("second person"), body: "Which person?" }));
    expect(await db.run(decide(ana, doc, "changes_requested"))).toMatchObject({ status: "in_progress", threadId: null });
    const view = await db.run(getDocument(ana, doc, { revision: "latest" }));
    expect(view.reviews[0]).toMatchObject({ decision: "changes_requested", reason: null });
    expect(await db.run(listThreads(ana, doc))).toHaveLength(1);
  });

  it("turns the note into a general thread by the reviewer, linked to the review, kept as the reason too", async () => {
    const doc = await inReview();
    const { threadId } = await db.run(decide(ana, doc, "changes_requested", " Split the limits into their own tab. "));
    const [thread] = await db.run(listThreads(ilse, doc, { revision: "latest" }));
    expect(thread).toMatchObject({
      id: threadId,
      part: null,
      section: null,
      sectionTitle: null,
      quote: null,
      outdated: false,
      resolved: null,
      review: { reviewer: { id: ana.memberId, name: "Ana Silva" } },
      revisionNumber: 1,
    });
    expect(thread!.comments[0]).toMatchObject({ body: "Split the limits into their own tab.", author: { name: "Ana Silva" }, viaAgent: false });
    const view = await db.run(getDocument(ana, doc, { revision: "latest" }));
    expect(view.reviews[0]!.reason).toBe("Split the limits into their own tab.");
    expect(view.document.openThreads).toBe(1);
  });

  it("works like any other thread: never outdated, agents reply, people resolve", async () => {
    const doc = await inReview();
    const { threadId } = await db.run(decide(ana, doc, "changes_requested", "Rework it."));
    await db.run(submitRevision(ilseAgent, doc, spec("Held until two admins approve.\n\n# Limits\nUp to 10k.")));
    await db.run(reply(ilseAgent, threadId!, "Reworked in revision 2."));
    let [thread] = await db.run(listThreads(ana, doc, { revision: "latest", status: "open" }));
    expect(thread).toMatchObject({ id: threadId, outdated: false, canResolve: true });
    expect(thread!.comments.map((c) => c.body)).toEqual(["Rework it.", "Reworked in revision 2."]);

    expect((await outcome(setResolved(ilseAgent, threadId!, true))).error?._tag).toBe("NotAllowed");
    await db.run(setResolved(ana, threadId!, true));
    [thread] = await db.run(listThreads(ana, doc, { revision: "latest" }));
    expect(thread!.resolved?.by.name).toBe("Ana Silva");
    expect(await db.run(listThreads(ana, doc, { status: "open" }))).toHaveLength(0);
  });
});
