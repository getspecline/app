import type { Actor } from "@specline/contract";
import { eq } from "drizzle-orm";
import type * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import { query, schema } from "./db/index.ts";
import { getFile, getFileFor, saveFile } from "./files.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();
let actor: Actor;
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);

/** The tag of the error an effect fails with, or "ok". */
const failure = async <A, E>(effect: Effect.Effect<A, E, any>) => {
  const exit = await db.exit(effect);
  if (Exit.isSuccess(exit)) return "ok";
  const reason = exit.cause.reasons.find((r) => r._tag === "Fail");
  return reason && "error" in reason ? (reason.error as { _tag: string })._tag : "defect";
};

beforeAll(async () => {
  const ws = await db.run(testWorkspace("files"));
  const m = await db.run(testMember(ws.id, { email: "a@example.com", name: "A", role: "admin" }));
  actor = { ...m, viaAgent: true, clientName: "Claude Code" };
});

describe("files", () => {
  it("stores an image and gives it back byte for byte", async () => {
    const saved = await db.run(saveFile(actor, { filename: "team-desktop.png", bytes: png }));
    expect(saved.url).toBe(`/files/${saved.id}`);
    const file = await db.run(getFile(actor, saved.id));
    expect(file.contentType).toBe("image/png");
    expect(new Uint8Array(file.bytes)).toEqual(png);
    expect(file.viaAgent).toBe(true);
  });

  it("gives a file to an account that is an active member of its workspace, by user id", async () => {
    const ws = await db.run(testWorkspace("files-for"));
    const owner = await db.run(testMember(ws.id, { email: "o@example.com", name: "O", userId: "user-o" }));
    const saved = await db.run(saveFile(owner, { filename: "shot.png", bytes: png }));
    expect((await db.run(getFileFor("user-o", saved.id))).filename).toBe("shot.png");
    // No member row for this account, or a malformed id: not found.
    expect(await failure(getFileFor("user-nobody", saved.id))).toBe("NotFound");
    expect(await failure(getFileFor("user-o", "not-a-uuid"))).toBe("NotFound");
    expect(await failure(getFileFor("user-o", "00000000-0000-0000-0000-000000000000"))).toBe("NotFound");
    // Removed from the workspace: not found any more.
    await db.run(query((d) => d.update(schema.members).set({ removedAt: new Date() }).where(eq(schema.members.id, owner.memberId))));
    expect(await failure(getFileFor("user-o", saved.id))).toBe("NotFound");
  });

  it("refuses anything that is not an image", async () => {
    const exit = await db.exit(saveFile(actor, { filename: "notes.html", bytes: png }));
    expect(Exit.isFailure(exit)).toBe(true);
  });

  it("refuses SVG: diagrams are written as Mermaid, not uploaded", async () => {
    const exit = await db.exit(saveFile(actor, { filename: "architecture.svg", bytes: new TextEncoder().encode("<svg/>") }));
    expect(Exit.isFailure(exit)).toBe(true);
  });

  it("refuses files over 5 MB", async () => {
    const exit = await db.exit(saveFile(actor, { filename: "big.png", bytes: new Uint8Array(5 * 1024 * 1024 + 1) }));
    expect(Exit.isFailure(exit)).toBe(true);
  });
});
