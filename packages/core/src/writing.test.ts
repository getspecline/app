import type { Actor } from "@specline/contract";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import { query, schema } from "./db/index.ts";
import { createDocument, decide, getDocument, listDocuments, requestReview } from "./documents.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";
import { discardWriting, finishWriting, getWriting, reportProgress, setOutline, startWriting, writeSection } from "./writing.ts";

const db = await testDatabase();

let ilse: Actor;
let ilseAgent: Actor;
let ilseOtherAgent: Actor;
let tomasAgent: Actor;

const outcome = async <A, E>(effect: Effect.Effect<A, E, any>) => {
  const exit = await db.exit(effect);
  if (Exit.isSuccess(exit)) return { ok: exit.value };
  const error = exit.cause.reasons.find((r) => r._tag === "Fail");
  return { error: error && "error" in error ? (error.error as { _tag: string; message: string }) : undefined };
};

const spec = (title: string) => `---
title: ${title}
---

# Summary
Limits on transfers.

# Behaviour
Held until a second person approves.

<!-- instructions -->

Build the approval record.
`;

const outline = [
  { part: "design" as const, title: "Summary", intent: "What it is." },
  { part: "design" as const, title: "Behaviour", intent: "What happens." },
  { part: "implementation" as const, title: "Data", intent: "The tables." },
];

beforeAll(async () => {
  const ws = await db.run(testWorkspace("writing"));
  const [a, b] = await db.run(
    Effect.all([
      testMember(ws.id, { email: "ilse@frontyr.example", name: "Ilse Brandt", role: "member" }),
      testMember(ws.id, { email: "tomas@frontyr.example", name: "Tomás Reyes", role: "member" }),
    ]),
  );
  ilse = a;
  ilseAgent = { ...a, viaAgent: true, clientName: "Claude Code" };
  ilseOtherAgent = { ...a, viaAgent: true, clientName: "Cursor" };
  tomasAgent = { ...b, viaAgent: true, clientName: "Claude Code" };
});

describe("startWriting", () => {
  it("creates a spec in status writing with no revision (R5)", async () => {
    const started = await db.run(startWriting(ilseAgent, { title: "Transfer limits" }));
    const listed = (await db.run(listDocuments(ilse))).find((d) => d.id === started.id)!;
    expect(listed.status).toBe("writing");
    expect(listed.writing).toMatchObject({ note: "", stalled: false });
    expect((await outcome(getDocument(ilse, started.slug))).error?._tag).toBe("NotFound");
  });

  it("gives the same connection its session back (R7) and refuses another (R6)", async () => {
    const started = await db.run(startWriting(ilseAgent, { title: "Nicknames" }));
    const again = await db.run(startWriting(ilseAgent, { title: "Nicknames", document: started.slug }));
    expect(again).toMatchObject({ id: started.id, resumed: true });

    const other = await outcome(startWriting(ilseOtherAgent, { title: "Nicknames", document: started.slug }));
    expect(other.error?._tag).toBe("WritingConflict");
    expect(other.error?.message).toContain("Claude Code");
  });
});

describe("setOutline", () => {
  it("rejects a tab its part does not have (R8)", async () => {
    const { slug } = await db.run(startWriting(ilseAgent, { title: "Outline check" }));
    const result = await outcome(setOutline(ilseAgent, slug, [{ part: "design", title: "Overview", intent: "" }]));
    expect(result.error?._tag).toBe("InvalidInput");
  });

  it("keeps the previous outline and reports added, moved and removed tabs (R9)", async () => {
    const { slug } = await db.run(startWriting(ilseAgent, { title: "Outline diff" }));
    await db.run(setOutline(ilseAgent, slug, outline));
    await db.run(writeSection(ilseAgent, slug, { part: "implementation", title: "Data", markdown: "Two tables." }));
    const changed = await db.run(
      setOutline(ilseAgent, slug, [
        { part: "design", title: "Behaviour", intent: "What happens." },
        { part: "design", title: "Summary", intent: "What it is." },
        { part: "design", title: "Decisions", intent: "Why." },
      ]),
    );
    expect(changed.added).toEqual(["Decisions"]);
    expect(changed.moved.length).toBe(1);
    expect(changed.removed).toEqual(["Data"]);
    expect(changed.outline.find((i) => i.key === "data")).toMatchObject({ removed: true });

    const view = (await db.run(getWriting(ilse, slug)))!;
    expect(view.previousOutline?.map((i) => i.key)).toEqual(["summary", "behaviour", "data"]);
  });
});

describe("writeSection", () => {
  it("refuses two tabs at once (R10)", async () => {
    const { slug } = await db.run(startWriting(ilseAgent, { title: "Two headings" }));
    const result = await outcome(writeSection(ilseAgent, slug, { part: "design", title: "Summary", markdown: "One.\n\n# Behaviour\nTwo." }));
    expect(result.error?._tag).toBe("InvalidSpecFile");
  });

  it("stores passes, compares each with the one before and skips identical text (R11–R13, R15)", async () => {
    const { slug } = await db.run(startWriting(ilseAgent, { title: "Passes" }));
    await db.run(setOutline(ilseAgent, slug, [{ part: "design", title: "Summary", intent: "" }, { part: "implementation", title: "Data", intent: "" }]));

    const first = await db.run(writeSection(ilseAgent, slug, { part: "design", title: "Summary", markdown: "Transfers above a limit wait.\n\n- one\n- two" }));
    expect(first).toMatchObject({ number: 1, summary: { added: 2, changed: 0, removed: 0 } });
    expect((await db.run(getWriting(ilse, slug)))!).toMatchObject({ step: "writing", note: "Writing Summary" });

    const second = await db.run(writeSection(ilseAgent, slug, { part: "design", title: "Summary", markdown: "Transfers above the limit wait for approval.\n\n- one\n- two" }));
    expect(second).toMatchObject({ number: 2, summary: { added: 0, changed: 1, removed: 0 } });
    const view = (await db.run(getWriting(ilse, slug)))!;
    expect(view).toMatchObject({ step: "revising", note: "Revising Summary" });
    expect(view.events[0]).toMatchObject({ kind: "pass", detail: "Revising Summary", summary: { added: 0, changed: 1, removed: 0 } });
    expect(view.sectionKey).toBe("design/summary");
    expect(view.tabs[0]!.pass).toMatchObject({ number: 2, baseline: "Transfers above a limit wait.\n\n- one\n- two" });

    const same = await db.run(writeSection(ilseAgent, slug, { part: "design", title: "Summary", markdown: "Transfers above the limit wait for approval.\n\n- one\n- two" }));
    expect(same.unchanged).toBe(true);

    // Behaviour is not in the outline: it goes after the last design tab.
    await db.run(writeSection(ilseAgent, slug, { part: "design", title: "Behaviour", markdown: "Held." }));
    expect((await db.run(getWriting(ilse, slug)))!.tabs.map((t) => t.key)).toEqual(["summary", "behaviour", "data"]);
  });

  it("compares a rewrite's first pass with the live revision (R14)", async () => {
    const created = await db.run(createDocument(ilseAgent, spec("Rewrite me")));
    await db.run(startWriting(ilseAgent, { title: "Rewrite me", document: created.slug }));
    const pass = await db.run(writeSection(ilseAgent, created.slug, { part: "design", title: "Summary", markdown: "Limits on transfers and cards." }));
    expect(pass.summary).toEqual({ added: 0, changed: 1, removed: 0 });
    const view = (await db.run(getWriting(ilse, created.slug)))!;
    expect(view.tabs.find((t) => t.key === "summary")!.pass).toMatchObject({ baseline: "Limits on transfers.", baselineRevision: 1 });
  });

  it("refuses another member's agent (R25)", async () => {
    const { slug } = await db.run(startWriting(ilseAgent, { title: "Not yours" }));
    const result = await outcome(writeSection(tomasAgent, slug, { part: "design", title: "Summary", markdown: "Mine now." }));
    expect(result.error?._tag).toBe("NotAllowed");
  });
});

describe("reportProgress", () => {
  it("updates the session and keeps one of two quick step reports (R16, R17)", async () => {
    const { slug, id } = await db.run(startWriting(ilseAgent, { title: "Progress" }));
    await db.run(setOutline(ilseAgent, slug, outline));
    const first = await db.run(reportProgress(ilseAgent, slug, "Reading the transfer code", "researching", "Data"));
    const second = await db.run(reportProgress(ilseAgent, slug, "Still reading", "researching", "Data"));
    expect(first.dropped).toBe(false);
    expect(second.dropped).toBe(true);

    const view = (await db.run(getWriting(ilse, slug)))!;
    expect(view).toMatchObject({ step: "researching", sectionKey: "implementation/data", note: "Reading the transfer code" });
    const progress = await db.run(query((db) => db.select().from(schema.events).where(eq(schema.events.documentId, id))));
    expect(progress.filter((e) => e.kind === "progress").map((e) => [e.step, e.sectionKey])).toEqual([["researching", "implementation/data"]]);
  });

  it("marks a session idle for 31 minutes stalled (R23)", async () => {
    const { slug, id } = await db.run(startWriting(ilseAgent, { title: "Idle" }));
    await db.run(
      query((db) => db.update(schema.writingSessions).set({ activeAt: new Date(Date.now() - 31 * 60_000) }).where(eq(schema.writingSessions.documentId, id))),
    );
    expect((await db.run(getWriting(ilse, slug)))!.stalled).toBe(true);
    expect((await db.run(listDocuments(ilse))).find((d) => d.id === id)!.writing?.stalled).toBe(true);
  });
});

describe("finishWriting", () => {
  it("builds revision 1 from the latest passes in outline order, leaving out removed and unwritten tabs (R18, R19)", async () => {
    const { slug } = await db.run(startWriting(ilseAgent, { title: "Finish new" }));
    await db.run(setOutline(ilseAgent, slug, [...outline, { part: "instructions", title: "Instructions", intent: "Build it." }]));
    await db.run(writeSection(ilseAgent, slug, { part: "implementation", title: "Data", markdown: "Tables." }));
    await db.run(writeSection(ilseAgent, slug, { part: "design", title: "Summary", markdown: "First." }));
    await db.run(writeSection(ilseAgent, slug, { part: "design", title: "Summary", markdown: "Second." }));
    await db.run(writeSection(ilseAgent, slug, { part: "design", title: "Decisions", markdown: "Gone soon." }));
    await db.run(writeSection(ilseAgent, slug, { part: "instructions", title: "Instructions", markdown: "# Build\n\nDo it." }));
    await db.run(setOutline(ilseAgent, slug, [...outline, { part: "instructions", title: "Instructions", intent: "Build it." }]));

    const finished = await db.run(finishWriting(ilseAgent, slug));
    expect(finished).toMatchObject({ revision: 1, status: "draft", skipped: ["Behaviour"] });
    const view = await db.run(getDocument(ilse, slug));
    expect(view.document.status).toBe("draft");
    expect(view.document.writing).toBeNull();
    expect(view.sections.map((s) => `${s.part}:${s.key}:${s.markdown}`)).toEqual([
      "design:summary:Second.",
      "implementation:data:Tables.",
      "instructions:instructions:# Build\n\nDo it.",
    ]);
    expect(await db.run(getWriting(ilse, slug))).toBeNull();
  });

  it("refuses with no tab written and keeps the session (R20)", async () => {
    const { slug } = await db.run(startWriting(ilseAgent, { title: "Empty" }));
    await db.run(setOutline(ilseAgent, slug, outline));
    expect((await outcome(finishWriting(ilseAgent, slug))).error?._tag).toBe("InvalidInput");
    expect(await db.run(getWriting(ilse, slug))).not.toBeNull();
  });

  it("proposes a revision of an approved spec and keeps the approved one (R21)", async () => {
    const created = await db.run(createDocument(ilseAgent, spec("Approved one")));
    await db.run(requestReview(ilse, created.slug, []));
    await db.run(decide(ilse, created.slug, "approved"));
    await db.run(startWriting(ilseAgent, { title: "Approved one", document: created.slug }));
    await db.run(writeSection(ilseAgent, created.slug, { part: "design", title: "Summary", markdown: "New summary." }));
    const finished = await db.run(finishWriting(ilseAgent, created.slug));
    expect(finished).toMatchObject({ revision: 2, state: "proposed", status: "approved" });
    const view = await db.run(getDocument(ilse, created.slug));
    expect(view.revision.number).toBe(1);
    expect(view.approvedRevisionNumber).toBe(1);
  });

  it("starts a rewrite from the live tabs and keeps the ones the agent does not send", async () => {
    const created = await db.run(createDocument(ilseAgent, spec("Small edit")));
    await db.run(startWriting(ilseAgent, { title: "Small edit", document: created.slug }));
    const before = (await db.run(getWriting(ilse, created.slug)))!;
    expect(before.tabs.map((t) => [t.key, t.pass, t.kept])).toEqual([
      ["summary", null, "Limits on transfers."],
      ["behaviour", null, "Held until a second person approves."],
      ["instructions", null, "Build the approval record."],
    ]);

    await db.run(writeSection(ilseAgent, created.slug, { part: "design", title: "Behaviour", markdown: "Held until Ana approves." }));
    const view = (await db.run(getWriting(ilse, created.slug)))!;
    expect(view.tabs.find((t) => t.key === "behaviour")!.kept).toBeNull();

    expect(await db.run(finishWriting(ilseAgent, created.slug))).toMatchObject({ revision: 2, skipped: [] });
    const saved = await db.run(getDocument(ilse, created.slug, { revision: "latest" }));
    expect(saved.sections.map((s) => `${s.key}:${s.markdown}`)).toEqual([
      "summary:Limits on transfers.",
      "behaviour:Held until Ana approves.",
      "instructions:Build the approval record.",
    ]);
  });

  it("leaves out a live tab the rewrite's outline takes out", async () => {
    const created = await db.run(createDocument(ilseAgent, spec("Take out")));
    await db.run(startWriting(ilseAgent, { title: "Take out", document: created.slug }));
    const { outline: next } = await db.run(
      setOutline(ilseAgent, created.slug, [
        { part: "design", title: "Summary", intent: "Kept." },
        { part: "instructions", title: "Instructions", intent: "Kept." },
      ]),
    );
    expect(next.filter((t) => t.removed).map((t) => t.key)).toEqual(["behaviour"]);

    await db.run(finishWriting(ilseAgent, created.slug));
    const saved = await db.run(getDocument(ilse, created.slug, { revision: "latest" }));
    expect(saved.sections.map((s) => s.key)).toEqual(["summary", "instructions"]);
  });

  it("moves a spec in review back to in progress (R22)", async () => {
    const created = await db.run(createDocument(ilseAgent, spec("In review")));
    await db.run(requestReview(ilse, created.slug, []));
    await db.run(startWriting(ilseAgent, { title: "In review", document: created.slug }));
    await db.run(writeSection(ilseAgent, created.slug, { part: "design", title: "Summary", markdown: "Changed." }));
    expect(await db.run(finishWriting(ilseAgent, created.slug))).toMatchObject({ status: "in_progress" });
    expect((await db.run(getDocument(ilse, created.slug))).document.status).toBe("in_progress");
  });
});

describe("discardWriting", () => {
  it("is for people only; deletes a new spec and keeps a rewrite's live revision (R24)", async () => {
    const fresh = await db.run(startWriting(ilseAgent, { title: "Throwaway" }));
    expect((await outcome(discardWriting(ilseAgent, fresh.slug))).error?._tag).toBe("NotAllowed");
    expect(await db.run(discardWriting(ilse, fresh.slug))).toEqual({ deleted: true });
    expect((await db.run(listDocuments(ilse))).some((d) => d.id === fresh.id)).toBe(false);

    const created = await db.run(createDocument(ilseAgent, spec("Keep me")));
    await db.run(startWriting(ilseAgent, { title: "Keep me", document: created.slug }));
    await db.run(writeSection(ilseAgent, created.slug, { part: "design", title: "Summary", markdown: "Rewritten." }));
    expect(await db.run(discardWriting(ilse, created.slug))).toEqual({ deleted: false });
    const view = await db.run(getDocument(ilse, created.slug));
    expect(view.sections.find((s) => s.key === "summary")!.markdown).toBe("Limits on transfers.");
    expect(await db.run(getWriting(ilse, created.slug))).toBeNull();
  });
});
