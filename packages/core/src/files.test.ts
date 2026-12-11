import type { Actor } from "@specline/contract";
import { eq } from "drizzle-orm";
import type * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import { query, schema } from "./db/index.ts";
import { getFile, getFileFor, saveFile } from "./files.ts";
import { agentActor } from "./members.ts";
import { IMAGES } from "./test/images.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();
let actor: Actor;
const png = IMAGES.png;

/** The message an effect fails with, or "ok". */
const reason = async <A, E>(effect: Effect.Effect<A, E, any>) => {
  const exit = await db.exit(effect);
  if (Exit.isSuccess(exit)) return "ok";
  const r = exit.cause.reasons.find((r) => r._tag === "Fail");
  return r && "error" in r ? (r.error as { message: string }).message : "defect";
};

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

  it("refuses files over 5 MB and empty files", async () => {
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(png);
    expect(await reason(saveFile(actor, { filename: "big.png", bytes: big }))).toBe("Files can be at most 5 MB.");
    expect(await reason(saveFile(actor, { filename: "empty.png", bytes: new Uint8Array() }))).toBe("The file is empty.");
  });

  // R8
  it("refuses contents that are not the image the name says", async () => {
    expect(await reason(saveFile(actor, { filename: "team-desktop.png", bytes: IMAGES.jpeg }))).toBe("The file is not a PNG image.");
    expect(await reason(saveFile(actor, { filename: "team-desktop.png", bytes: new TextEncoder().encode("not an image at all") }))).toBe(
      "The file is not a PNG image.",
    );
    expect(await reason(saveFile(actor, { filename: "photo.jpg", bytes: png }))).toBe("The file is not a JPEG image.");
    expect(await reason(saveFile(actor, { filename: "anim.gif", bytes: IMAGES.webp }))).toBe("The file is not a GIF image.");
    expect(await reason(saveFile(actor, { filename: "shot.webp", bytes: new TextEncoder().encode("RIFF....WAVE") }))).toBe("The file is not a WebP image.");
  });

  it("stores a real PNG, JPEG, WebP and GIF", async () => {
    for (const [filename, bytes, contentType] of [
      ["a.png", IMAGES.png, "image/png"],
      ["a.jpeg", IMAGES.jpeg, "image/jpeg"],
      ["a.webp", IMAGES.webp, "image/webp"],
      ["a.gif", IMAGES.gif, "image/gif"],
    ] as const) {
      const saved = await db.run(saveFile(actor, { filename, bytes }));
      expect(saved.contentType).toBe(contentType);
      expect(new Uint8Array((await db.run(getFile(actor, saved.id))).bytes)).toEqual(bytes);
    }
  });

  it("stores a file under the id it is given, once", async () => {
    const id = crypto.randomUUID();
    expect((await db.run(saveFile(actor, { id, filename: "first.png", bytes: png }))).id).toBe(id);
    expect(await failure(saveFile(actor, { id, filename: "second.gif", bytes: IMAGES.gif }))).toBe("Conflict");
    expect(await reason(saveFile(actor, { id, filename: "second.gif", bytes: IMAGES.gif }))).toBe("This upload link was already used.");
    const file = await db.run(getFile(actor, id));
    expect(file.filename).toBe("first.png");
    expect(new Uint8Array(file.bytes)).toEqual(png);
  });
});

describe("agentActor", () => {
  it("acts as an active member, via agent", async () => {
    const ws = await db.run(testWorkspace("agent-actor"));
    const m = await db.run(testMember(ws.id, { email: "z@example.com", name: "Zoe" }));
    expect(await db.run(agentActor(ws.id, m.memberId))).toEqual({ workspaceId: ws.id, memberId: m.memberId, name: "Zoe", role: m.role, viaAgent: true, clientName: null });
    // Another workspace's id, or a malformed one: not found.
    expect(await failure(agentActor(actor.workspaceId, m.memberId))).toBe("NotFound");
    expect(await failure(agentActor(ws.id, "nope"))).toBe("NotFound");
    // Removed since: not found.
    await db.run(query((d) => d.update(schema.members).set({ removedAt: new Date() }).where(eq(schema.members.id, m.memberId))));
    expect(await failure(agentActor(ws.id, m.memberId))).toBe("NotFound");
  });
});
