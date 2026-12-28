import { sql } from "drizzle-orm";
import { query } from "./db/index.ts";
import type { Actor } from "@specline/contract";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import {
  createDocument,
  decide,
  getDocument,
  getTree,
  listDocuments,
  requestReview,
  searchDocuments,
  setReviewers,
  submitRevision,
  updateFields,
} from "./documents.ts";
import { reportProgress } from "./writing.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();
let ws: { id: string; slug: string };

let ilse: Actor;
let ilseAgent: Actor;
let tomas: Actor;

const spec = (title: string, extra = "") => `---
title: ${title}
summary: ${title} in one line.
${extra}---

# Overview
A company sets a limit. Transfers above it wait for approval.

# Behaviour
Held until a second person approves.

<!-- implementation -->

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

beforeAll(async () => {
  ws = await db.run(testWorkspace("documents"));
  const [a, b] = await db.run(
    Effect.all([
      testMember(ws.id, { email: "ilse@frontyr.example", name: "Ilse Brandt", role: "admin" }),
      testMember(ws.id, { email: "tomas@frontyr.example", name: "Tomás Reyes", role: "admin" }),
    ]),
  );
  ilse = a;
  ilseAgent = { ...ilse, viaAgent: true, clientName: "Claude Code" };
  tomas = b;
});

describe("createDocument", () => {
  it("makes a draft with revision 1 and both parts", async () => {
    const created = await db.run(createDocument(ilseAgent, spec("Account nicknames")));
    expect(created.slug).toBe("account-nicknames");

    const view = await db.run(getDocument(ilse, created.id));
    expect(view.document.status).toBe("draft");
    expect(view.revision).toMatchObject({ number: 1, state: "draft", viaAgent: true, clientName: "Claude Code" });
    expect(view.sections.map((s) => `${s.part}:${s.key}`)).toEqual(["design:overview", "design:behaviour", "implementation:data"]);
  });

  it("refuses a file without a title and writes nothing", async () => {
    const before = (await db.run(listDocuments(ilse))).length;
    const result = await outcome(createDocument(ilse, "# Overview\nNo frontmatter"));
    expect(result.error?._tag).toBe("InvalidSpecFile");
    expect((await db.run(listDocuments(ilse))).length).toBe(before);
  });

  it("gives a second document with the same title its own slug", async () => {
    const created = await db.run(createDocument(ilse, spec("Account nicknames")));
    expect(created.slug).toBe("account-nicknames-2");
  });

  it("places a document under the parent named in the frontmatter", async () => {
    const parent = await db.run(createDocument(ilse, spec("Transfers")));
    const child = await db.run(createDocument(ilse, spec("Scheduled transfers", "parent: transfers\n")));
    const view = await db.run(getDocument(ilse, child.id));
    expect(view.document.parentId).toBe(parent.id);
    expect(view.document.path).toEqual(["Transfers"]);
  });

  it("refuses an unknown parent", async () => {
    const result = await outcome(createDocument(ilse, spec("Orphan", "parent: nowhere\n")));
    expect(result.error?._tag).toBe("InvalidSpecFile");
    expect(String((result.error as { message?: string }).message)).toContain("get_tree");
  });
});

describe("review", () => {
  it("runs from draft to approved, and agents cannot approve", async () => {
    const { id } = await db.run(createDocument(ilseAgent, spec("Transfer approvals")));

    await db.run(requestReview(ilseAgent, id, ["tomas@frontyr.example"]));
    expect((await db.run(getDocument(ilse, id))).document.status).toBe("in_review");
    expect((await db.run(listDocuments(tomas))).find((d) => d.id === id)?.waitingForMe).toBe(true);

    const agentTry = await outcome(decide({ ...tomas, viaAgent: true, clientName: "Claude Code" }, id, "approved"));
    expect(agentTry.error?._tag).toBe("NotAllowed");

    const notReviewer = await outcome(decide(ilse, id, "approved"));
    expect(notReviewer.error?._tag).toBe("NotAllowed");

    await db.run(decide(tomas, id, "approved"));
    const view = await db.run(getDocument(ilse, id));
    expect(view.document.status).toBe("approved");
    expect(view.revision.state).toBe("approved");
    expect(view.approvedRevisionNumber).toBe(1);

    const twice = await outcome(decide(tomas, id, "approved"));
    expect(twice.error?._tag).toBe("AlreadyDecided");
  });

  it("sends a document back to in progress when changes are requested, and needs a reason", async () => {
    const { id } = await db.run(createDocument(ilse, spec("Card limits")));
    await db.run(requestReview(ilse, id, ["tomas@frontyr.example"]));

    const noReason = await outcome(decide(tomas, id, "changes_requested"));
    expect(noReason.error?._tag).toBe("InvalidInput");

    await db.run(decide(tomas, id, "changes_requested", "Say what happens on the send date."));
    const view = await db.run(getDocument(ilse, id));
    expect(view.document.status).toBe("in_progress");
    expect(view.reviews[0]).toMatchObject({ decision: "changes_requested", reason: "Say what happens on the send date." });
  });

  it("keeps the approved revision live while a change is proposed", async () => {
    const { id } = await db.run(createDocument(ilse, spec("Freeze a card")));
    await db.run(requestReview(ilse, id, ["tomas@frontyr.example"]));
    await db.run(decide(tomas, id, "approved"));

    await db.run(submitRevision(ilseAgent, id, spec("Freeze a card").replace("Held until", "Frozen until")));

    const live = await db.run(getDocument(ilse, id));
    expect(live.revision.number).toBe(1);
    expect(live.sections[1]?.markdown).toContain("Held until");

    const latest = await db.run(getDocument(ilse, id, { revision: "latest" }));
    expect(latest.revision).toMatchObject({ number: 2, state: "proposed" });
    expect(latest.sections[1]?.markdown).toContain("Frozen until");
  });

  it("asks the person the agent acts for when no reviewer is named", async () => {
    const { id } = await db.run(createDocument(ilseAgent, spec("Account nicknames draft")));
    const result = await db.run(requestReview(ilseAgent, id, []));
    expect(result.reviewers).toEqual(["Ilse Brandt"]);
    expect((await db.run(listDocuments(ilse))).find((d) => d.id === id)?.waitingForMe).toBe(true);
  });

  it("finds a reviewer named by id in upper case", async () => {
    const { id } = await db.run(createDocument(ilse, spec("Shouted ids")));
    const result = await db.run(requestReview(ilse, id, [tomas.memberId.toUpperCase()]));
    expect(result.reviewers).toEqual(["Tomás Reyes"]);
  });

  it("refuses to request review on a document already in review", async () => {
    const { id } = await db.run(createDocument(ilse, spec("Virtual cards")));
    await db.run(requestReview(ilse, id, ["tomas@frontyr.example"]));
    const again = await outcome(requestReview(ilse, id, ["tomas@frontyr.example"]));
    expect(again.error?._tag).toBe("WrongStatus");
  });
});

describe("reviewers", () => {
  it("needs every reviewer's approval, and shows where each one stands", async () => {
    const { id } = await db.run(createDocument(ilse, spec("Two reviewers")));
    await db.run(requestReview(ilse, id, ["tomas@frontyr.example", "ilse@frontyr.example"]));
    await db.run(decide(tomas, id, "approved"));
    let row = (await db.run(listDocuments(ilse))).find((d) => d.id === id)!;
    expect(row.status).toBe("in_review");
    expect(row.reviewers.map((r) => [r.name, r.decision])).toEqual([
      ["Ilse Brandt", "pending"],
      ["Tomás Reyes", "approved"],
    ]);
    await db.run(decide(ilse, id, "approved"));
    row = (await db.run(listDocuments(ilse))).find((d) => d.id === id)!;
    expect(row.status).toBe("approved");
  });

  it("asks the document's reviewers when no one is named, the person asking when it has none", async () => {
    const { id } = await db.run(createDocument(ilseAgent, spec("Assigned reviewers")));
    await db.run(setReviewers(ilse, id, [tomas.memberId]));
    expect((await db.run(listDocuments(ilse))).find((d) => d.id === id)!.reviewers).toEqual([{ id: tomas.memberId, name: "Tomás Reyes", decision: null }]);
    const asked = await db.run(requestReview(ilseAgent, id, []));
    expect(asked.reviewers).toEqual(["Tomás Reyes"]);
  });

  it("changes who is waited for while in review, approving once everyone left has approved", async () => {
    const { id } = await db.run(createDocument(ilse, spec("Reviewers in review")));
    await db.run(requestReview(ilse, id, [tomas.memberId, ilse.memberId]));
    await db.run(decide(tomas, id, "approved"));
    expect((await outcome(setReviewers(ilse, id, []))).error?._tag).toBe("InvalidInput");
    const after = await db.run(setReviewers(ilse, id, [tomas.memberId]));
    expect(after.status).toBe("approved");
    expect(after.reviewers).toEqual([{ id: tomas.memberId, name: "Tomás Reyes", decision: "approved" }]);
  });

  it("is for people who manage the document", async () => {
    const { id } = await db.run(createDocument(ilse, spec("Reviewers refused")));
    expect((await outcome(setReviewers(ilseAgent, id, [tomas.memberId]))).error?._tag).toBe("NotAllowed");
    expect((await outcome(setReviewers(ilse, id, ["00000000-0000-0000-0000-000000000000"]))).error?._tag).toBe("NotFound");
  });
});

describe("reading", () => {
  it("omits historical agent content from the source, tabs and search results", async () => {
    const { id } = await db.run(createDocument(ilse, spec("Legacy transfer")));
    const original = await db.run(getDocument(ilse, id));
    const legacy = original.source + "\n<!-- instructions -->\n\nRetiredpayload";
    await db.run(query((db) => db.execute(sql`UPDATE revisions SET source = ${legacy} WHERE id = ${original.revision.id}`)));
    await db.run(query((db) => db.execute(sql`INSERT INTO sections (revision_id, part, key, title, position, markdown)
      VALUES (${original.revision.id}, 'instructions', 'instructions', 'Instructions', 0, 'Retiredpayload')`)));
    const view = await db.run(getDocument(ilse, id));
    expect(view.source).toBe(original.source);
    expect(view.sections).toEqual(original.sections);
    expect(await db.run(searchDocuments(ilse, "Retiredpayload"))).toEqual([]);
  });

  it("returns one part or one section on request", async () => {
    const { id } = await db.run(createDocument(ilse, spec("Saved recipients")));
    const implementation = await db.run(getDocument(ilse, id, { part: "implementation" }));
    expect(implementation.sections.map((s) => s.key)).toEqual(["data"]);
    const one = await db.run(getDocument(ilse, "saved-recipients", { section: "behaviour" }));
    expect(one.sections.map((s) => s.key)).toEqual(["behaviour"]);
  });

  it("finds a document by a word in its sections", async () => {
    await db.run(createDocument(ilse, spec("Statements").replace("One new approval record", "A monthly PDF statement")));
    const hits = await db.run(searchDocuments(ilse, "monthly statement"));
    expect(hits.map((h) => h.document.title)).toContain("Statements");
    expect(hits.find((h) => h.document.title === "Statements")?.section.key).toBe("data");
  });

  it("lists parents before their children in the tree", async () => {
    const tree = await db.run(getTree(ilse));
    const parent = tree.findIndex((n) => n.title === "Transfers");
    const child = tree.findIndex((n) => n.title === "Scheduled transfers");
    expect(parent).toBeGreaterThanOrEqual(0);
    expect(child).toBeGreaterThan(parent);
    expect(tree[child]?.depth).toBe(1);
  });

  it("shows what an agent said it is doing", async () => {
    const { id } = await db.run(createDocument(ilseAgent, spec("Invitations")));
    await db.run(reportProgress(ilseAgent, id, "Writing Behaviour"));
    const row = (await db.run(listDocuments(ilse))).find((d) => d.id === id);
    expect(row).toMatchObject({ activity: "Writing Behaviour", changedViaAgent: true });
  });
});

describe("updateFields", () => {
  it("sets tags, a due date and a priority, changing only what is given", async () => {
    const { id } = await db.run(createDocument(ilse, spec("Fields")));
    const fresh = (await db.run(listDocuments(ilse))).find((d) => d.id === id)!;
    expect(fresh).toMatchObject({ tags: [], dueDate: null, priority: null });

    const tagged = await db.run(updateFields(tomas, id, { tags: [" Payments ", "payments", "Q3  launch", ""], priority: "high" }));
    expect(tagged).toMatchObject({ tags: ["Payments", "Q3 launch"], priority: "high", dueDate: null });

    const dated = await db.run(updateFields(ilse, id, { dueDate: "2026-12-24" }));
    expect(dated).toMatchObject({ tags: ["Payments", "Q3 launch"], priority: "high", dueDate: "2026-12-24" });

    const cleared = await db.run(updateFields(ilse, id, { dueDate: null, priority: null }));
    expect(cleared).toMatchObject({ dueDate: null, priority: null });
  });

  it("refuses agents, a malformed date and too many tags", async () => {
    const { id } = await db.run(createDocument(ilse, spec("Fields refused")));
    expect((await outcome(updateFields(ilseAgent, id, { priority: "low" }))).error?._tag).toBe("NotAllowed");
    expect((await outcome(updateFields(ilse, id, { dueDate: "24/12/2026" }))).error?._tag).toBe("InvalidInput");
    expect((await outcome(updateFields(ilse, id, { tags: Array.from({ length: 11 }, (_, i) => `t${i}`) }))).error?._tag).toBe("InvalidInput");
  });

  it("assigns someone in the workspace, and clears it", async () => {
    const { id } = await db.run(createDocument(ilse, spec("Assigned")));
    expect((await db.run(updateFields(ilse, id, { assigneeId: tomas.memberId }))).assignee).toMatchObject({ id: tomas.memberId });
    expect((await outcome(updateFields(ilse, id, { assigneeId: "not-a-member" }))).error?._tag).toBe("NotFound");
    expect((await outcome(updateFields(ilse, id, { assigneeId: "00000000-0000-4000-8000-000000000000" }))).error?._tag).toBe("NotFound");
    expect((await db.run(updateFields(ilse, id, { assigneeId: null }))).assignee).toBeNull();
  });
});
