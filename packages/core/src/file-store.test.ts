import { createServer, type Server } from "node:http";
import type { Actor } from "@specline/contract";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { query, schema } from "./db/index.ts";
import { FileStorage, type FileStore, fileKey, s3FileStore } from "./file-store.ts";
import { getFile, getFileFor, saveFile } from "./files.ts";
import { IMAGES } from "./test/images.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

/**
 * A stand-in for an S3-compatible bucket: objects in memory under `/<bucket>/<key>`. `failWith` makes
 * every request answer that status instead, and each request is recorded with its signature header.
 */
const fakeS3 = () => {
  const objects = new Map<string, Buffer>();
  const requests: { method: string; path: string; authorization: string }[] = [];
  const state = { failWith: 0 };
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const path = decodeURIComponent(new URL(req.url!, "http://x").pathname);
      requests.push({ method: req.method!, path, authorization: String(req.headers.authorization ?? "") });
      if (state.failWith) return res.writeHead(state.failWith).end("<Error/>");
      if (req.method === "PUT") return objects.set(path, Buffer.concat(chunks)), res.writeHead(200).end();
      if (req.method === "DELETE") return objects.delete(path), res.writeHead(204).end();
      const object = objects.get(path);
      return object ? res.writeHead(200).end(object) : res.writeHead(404).end("<Error><Code>NoSuchKey</Code></Error>");
    });
  });
  return { server, objects, requests, state };
};

const s3 = fakeS3();
let endpoint = "";
const BUCKET = "specline-test-files";
let store: FileStore;
const db = await testDatabase();
let actor: Actor;

beforeAll(async () => {
  await new Promise<void>((resolve) => s3.server.listen(0, "127.0.0.1", resolve));
  endpoint = `http://127.0.0.1:${(s3.server.address() as { port: number }).port}`;
  store = s3FileStore({ endpoint, bucket: BUCKET, accessKeyId: "key-id", secretAccessKey: "key-secret", region: "auto" });
  const ws = await db.run(testWorkspace("bucket"));
  const m = await db.run(testMember(ws.id, { email: "b@example.com", name: "B", role: "admin", userId: "user-b" }));
  actor = { ...m, viaAgent: true, clientName: "Claude Code" };
});

afterAll(() => new Promise<void>((resolve) => s3.server.close(() => resolve())));

/** Runs with the fake bucket as the install's file storage. */
const withBucket = <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.provideService(effect, FileStorage, store);
const objectPath = (fileId: string) => `/${BUCKET}/${fileKey(actor.workspaceId, fileId)}`;
const row = async (id: string) => (await db.run(query((d) => d.select().from(schema.files).where(eq(schema.files.id, id)))))[0];

/** The tag of the error an effect fails with, or "ok". */
const failure = async <A, E>(effect: Effect.Effect<A, E, any>) => {
  const exit = await db.exit(effect);
  if (Exit.isSuccess(exit)) return "ok";
  const reason = exit.cause.reasons.find((r) => r._tag === "Fail");
  return reason && "error" in reason ? (reason.error as { _tag: string })._tag : "defect";
};

describe("s3FileStore", () => {
  it("writes, reads and deletes signed, path-style requests", async () => {
    await Effect.runPromise(store.put("workspaces/w/files/f", IMAGES.png, "image/png"));
    const request = s3.requests.at(-1)!;
    expect(request).toMatchObject({ method: "PUT", path: `/${BUCKET}/workspaces/w/files/f` });
    expect(request.authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=key-id\/\d{8}\/auto\/s3\/aws4_request/);
    expect(await Effect.runPromise(store.get("workspaces/w/files/f"))).toEqual(IMAGES.png);
    await Effect.runPromise(store.delete("workspaces/w/files/f"));
    expect(s3.objects.has(`/${BUCKET}/workspaces/w/files/f`)).toBe(false);
  });

  it("answers NotFound for a missing object and StorageUnavailable for a failing or unreachable bucket", async () => {
    expect(await failure(store.get("workspaces/w/files/missing"))).toBe("NotFound");
    s3.state.failWith = 500;
    try {
      expect(await failure(store.put("k", IMAGES.png, "image/png"))).toBe("StorageUnavailable");
      expect(await failure(store.get("k"))).toBe("StorageUnavailable");
    } finally {
      s3.state.failWith = 0;
    }
    const closed = s3FileStore({ endpoint: "http://127.0.0.1:1", bucket: BUCKET, accessKeyId: "a", secretAccessKey: "b", region: "auto" });
    expect(await failure(closed.get("k"))).toBe("StorageUnavailable");
  });
});

describe("files in a bucket", () => {
  // R2
  it("puts a new image in the bucket under its workspace and keeps no bytes in the row", async () => {
    const saved = await db.run(withBucket(saveFile(actor, { filename: "team.png", bytes: IMAGES.png })));
    expect(new Uint8Array(s3.objects.get(objectPath(saved.id))!)).toEqual(IMAGES.png);
    expect(await row(saved.id)).toMatchObject({ bytes: null, storageKey: fileKey(actor.workspaceId, saved.id), size: IMAGES.png.byteLength });
    expect(new Uint8Array((await db.run(withBucket(getFile(actor, saved.id)))).bytes)).toEqual(IMAGES.png);
  });

  // R1, R3
  it("keeps images saved without a bucket in Postgres, and still shows them once one is set", async () => {
    const saved = await db.run(saveFile(actor, { filename: "old.png", bytes: IMAGES.png }));
    expect(await row(saved.id)).toMatchObject({ storageKey: null });
    expect(s3.objects.has(objectPath(saved.id))).toBe(false);
    const before = s3.requests.length;
    expect(new Uint8Array((await db.run(withBucket(getFileFor("user-b", saved.id)))).bytes)).toEqual(IMAGES.png);
    expect(s3.requests.length).toBe(before);
  });

  // R5
  it("never asks the bucket for an image the account cannot see", async () => {
    const saved = await db.run(withBucket(saveFile(actor, { filename: "private.png", bytes: IMAGES.png })));
    const before = s3.requests.length;
    expect(await failure(withBucket(getFileFor("user-elsewhere", saved.id)))).toBe("NotFound");
    expect(s3.requests.length).toBe(before);
  });

  // R7
  it("checks the contents before writing anything to the bucket", async () => {
    const before = s3.requests.length;
    expect(await failure(withBucket(saveFile(actor, { filename: "shot.png", bytes: IMAGES.jpeg })))).toBe("InvalidInput");
    expect(s3.requests.length).toBe(before);
  });

  // R8
  it("refuses a reused link without touching the stored image", async () => {
    const id = crypto.randomUUID();
    await db.run(withBucket(saveFile(actor, { id, filename: "first.png", bytes: IMAGES.png })));
    const before = s3.requests.length;
    expect(await failure(withBucket(saveFile(actor, { id, filename: "second.gif", bytes: IMAGES.gif })))).toBe("Conflict");
    expect(s3.requests.length).toBe(before);
    expect(new Uint8Array(s3.objects.get(objectPath(id))!)).toEqual(IMAGES.png);
  });

  it("keeps no row when the bucket refuses the image, so the link can be used again", async () => {
    const id = crypto.randomUUID();
    s3.state.failWith = 503;
    try {
      expect(await failure(withBucket(saveFile(actor, { id, filename: "retry.png", bytes: IMAGES.png })))).toBe("StorageUnavailable");
    } finally {
      s3.state.failWith = 0;
    }
    expect(await row(id)).toBeUndefined();
    expect((await db.run(withBucket(saveFile(actor, { id, filename: "retry.png", bytes: IMAGES.png })))).id).toBe(id);
  });

  it("fails a read when the bucket is down, is missing the object, or is no longer configured", async () => {
    const saved = await db.run(withBucket(saveFile(actor, { filename: "gone.png", bytes: IMAGES.png })));
    s3.state.failWith = 500;
    try {
      expect(await failure(withBucket(getFileFor("user-b", saved.id)))).toBe("StorageUnavailable");
    } finally {
      s3.state.failWith = 0;
    }
    expect(await failure(getFileFor("user-b", saved.id))).toBe("StorageUnavailable");
    s3.objects.delete(objectPath(saved.id));
    expect(await failure(withBucket(getFileFor("user-b", saved.id)))).toBe("NotFound");
  });

  // R6
  it("names neither the endpoint, the bucket nor a key in errors or logs", async () => {
    const lines: string[] = [];
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void lines.push(args.map(String).join(" "))),
    );
    const saved = await db.run(withBucket(saveFile(actor, { filename: "quiet.png", bytes: IMAGES.png })));
    s3.state.failWith = 500;
    const exits: Exit.Exit<unknown, unknown>[] = await Promise.all([
      db.exit(withBucket(saveFile(actor, { filename: "quiet.png", bytes: IMAGES.png }))),
      db.exit(withBucket(getFileFor("user-b", saved.id))),
    ]);
    s3.state.failWith = 0;
    s3.objects.delete(objectPath(saved.id));
    exits.push(await db.exit(withBucket(getFileFor("user-b", saved.id))));
    spies.forEach((spy) => spy.mockRestore());
    const messages = exits.flatMap((exit) => (Exit.isFailure(exit) ? exit.cause.reasons.map((r) => ("error" in r ? String((r.error as Error).message) : "")) : []));
    expect(lines.length).toBeGreaterThan(0);
    for (const text of [...messages, ...lines]) {
      expect(text).not.toContain(endpoint);
      expect(text).not.toContain(BUCKET);
      expect(text).not.toContain("workspaces/");
    }
  });
});
