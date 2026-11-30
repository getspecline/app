import type { Actor } from "@specline/contract";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import { listFeedback, sendFeedback } from "./feedback.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();

let ilse: Actor;
let ana: Actor;
let other: Actor;

const outcome = async <A, E>(effect: Effect.Effect<A, E, any>) => {
  const exit = await db.exit(effect);
  if (Exit.isSuccess(exit)) return { ok: exit.value };
  const error = exit.cause.reasons.find((r) => r._tag === "Fail");
  return { error: error && "error" in error ? (error.error as { _tag: string; message: string }) : undefined };
};

beforeAll(async () => {
  const ws = await db.run(testWorkspace("feedback"));
  const elsewhere = await db.run(testWorkspace("feedback-elsewhere"));
  [ilse, ana, other] = await db.run(
    Effect.all([
      testMember(ws.id, { email: "ilse@frontyr.example", name: "Ilse Brandt", role: "admin" }),
      testMember(ws.id, { email: "ana@frontyr.example", name: "Ana Silva" }),
      testMember(elsewhere.id, { email: "zed@other.example", name: "Zed", role: "admin" }),
    ]),
  );
});

describe("sendFeedback", () => {
  it("keeps what a person wrote, trimmed, with the page they sent it from", async () => {
    const sent = await db.run(sendFeedback(ana, { kind: "idea", body: "  Let me pin specs.  ", page: "/feedback/specs" }));
    expect(sent).toMatchObject({ kind: "idea", body: "Let me pin specs.", page: "/feedback/specs", author: { id: ana.memberId, name: "Ana Silva" } });
  });

  it("refuses an empty note and agents", async () => {
    expect((await outcome(sendFeedback(ana, { kind: "other", body: "   " }))).error?._tag).toBe("InvalidInput");
    expect((await outcome(sendFeedback({ ...ana, viaAgent: true, clientName: "Claude Code" }, { kind: "idea", body: "More tools" }))).error?._tag).toBe("NotAllowed");
  });
});

describe("listFeedback", () => {
  it("shows admins their workspace's feedback, newest first", async () => {
    await db.run(sendFeedback(ilse, { kind: "problem", body: "The diagram overlaps." }));
    const list = await db.run(listFeedback(ilse));
    expect(list.map((f) => f.body)).toEqual(["The diagram overlaps.", "Let me pin specs."]);
    expect(await db.run(listFeedback(other))).toEqual([]);
  });

  it("refuses members who are not admins", async () => {
    expect((await outcome(listFeedback(ana))).error?._tag).toBe("NotAllowed");
  });
});
