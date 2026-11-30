import type { Actor } from "@specline/contract";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import { getFile, saveFile } from "./files.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();
let actor: Actor;
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);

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
