import { type Actor, Conflict, InvalidInput, NotFound, StorageUnavailable } from "@specline/contract";
import { and, eq, isNull } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { query, schema } from "./db/index.ts";
import { FileStorage, fileKey } from "./file-store.ts";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const FILE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

const ALLOWED = `Only screenshots and photos can be uploaded (${Object.keys(FILE_TYPES).join(", ")}). Write diagrams as a mermaid code block in the spec instead.`;

/** The content type a file name gives, when it is one specline takes. Otherwise InvalidInput, saying what is allowed. */
export const fileType = (filename: string) => {
  const contentType = FILE_TYPES[filename.toLowerCase().split(".").pop() ?? ""];
  return contentType ? Effect.succeed(contentType) : Effect.fail(new InvalidInput({ reason: ALLOWED }));
};

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
/** The first bytes of each type, by offset; `null` is any byte (WebP's size). */
const SIGNATURES: Record<string, { name: string; starts: ReadonlyArray<ReadonlyArray<number | null>> }> = {
  "image/png": { name: "PNG", starts: [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]] },
  "image/jpeg": { name: "JPEG", starts: [[0xff, 0xd8, 0xff]] },
  "image/gif": { name: "GIF", starts: [ascii("GIF87a"), ascii("GIF89a")] },
  "image/webp": { name: "WebP", starts: [[...ascii("RIFF"), null, null, null, null, ...ascii("WEBP")]] },
};

const startsWith = (bytes: Uint8Array, start: ReadonlyArray<number | null>) =>
  bytes.byteLength >= start.length && start.every((b, i) => b === null || bytes[i] === b);

/**
 * Stores a screenshot or photo a spec embeds and returns its id. Raster images only, up to 5 MB, whose
 * first bytes match the type the name gives: diagrams are written as Mermaid definitions in the spec,
 * never uploaded as pictures. An upload link passes the id it promised; a second save with that id is a Conflict.
 *
 * With a bucket, the row goes in first and claims the id, so a reused link is refused before it can
 * overwrite the stored object; if the object then cannot be written, the row is taken out again.
 */
export const saveFile = (actor: Actor, input: { id?: string; filename: string; contentType?: string; bytes: Uint8Array }) =>
  Effect.gen(function* () {
    const contentType = input.contentType ?? (yield* fileType(input.filename));
    const signature = SIGNATURES[contentType];
    if (!signature) return yield* new InvalidInput({ reason: ALLOWED });
    if (input.bytes.byteLength === 0) return yield* new InvalidInput({ reason: "The file is empty." });
    if (input.bytes.byteLength > MAX_FILE_BYTES) return yield* new InvalidInput({ reason: "Files can be at most 5 MB." });
    if (!signature.starts.some((start) => startsWith(input.bytes, start))) {
      return yield* new InvalidInput({ reason: `The file is not a ${signature.name} image.` });
    }
    const store = yield* FileStorage;
    const id = input.id ?? crypto.randomUUID();
    const storageKey = store ? fileKey(actor.workspaceId, id) : null;
    const [row] = yield* query((db) =>
      db
        .insert(schema.files)
        .values({
          id,
          workspaceId: actor.workspaceId,
          filename: input.filename.slice(0, 200),
          contentType,
          size: input.bytes.byteLength,
          bytes: storageKey ? null : input.bytes,
          storageKey,
          uploadedBy: actor.memberId,
          viaAgent: actor.viaAgent,
        })
        .onConflictDoNothing({ target: schema.files.id })
        .returning({ id: schema.files.id }),
    );
    if (!row) return yield* new Conflict({ reason: "This upload link was already used." });
    if (store && storageKey) {
      yield* store.put(storageKey, input.bytes, contentType).pipe(
        Effect.tapError(() => query((db) => db.delete(schema.files).where(eq(schema.files.id, id)))),
      );
    }
    return { id: row.id, url: `/files/${row.id}`, contentType };
  });

type FileRow = typeof schema.files.$inferSelect;

/** A file row with its bytes, from the row or from the bucket its key names. */
const withBytes = (file: FileRow) =>
  Effect.gen(function* () {
    if (file.bytes) return { ...file, bytes: file.bytes };
    const store = yield* FileStorage;
    // A row stored in a bucket, read by an install that no longer has one.
    if (!store || !file.storageKey) return yield* new StorageUnavailable({ operation: "get" });
    const bytes = yield* store.get(file.storageKey).pipe(
      Effect.tapError((error) => (error._tag === "NotFound" ? Effect.logError(`file ${file.id}: its stored object is missing`) : Effect.void)),
    );
    return { ...file, bytes };
  });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A file of the actor's workspace. One elsewhere, or a malformed id, is not found. */
export const getFile = (actor: Actor, id: string) =>
  (UUID.test(id)
    ? query((db) => db.select().from(schema.files).where(and(eq(schema.files.id, id), eq(schema.files.workspaceId, actor.workspaceId))))
    : Effect.succeed([])
  ).pipe(Effect.flatMap((rows) => (rows[0] ? withBytes(rows[0]) : Effect.fail(new NotFound({ what: "file", id })))));

/**
 * A file for an account rather than an actor, for a file URL (an `<img>` cannot name the workspace):
 * the account must be an active member of the file's workspace. Otherwise, or for a malformed id, not found.
 */
export const getFileFor = (userId: string, id: string) =>
  (UUID.test(id)
    ? query((db) =>
        db
          .select({ file: schema.files })
          .from(schema.files)
          .innerJoin(
            schema.members,
            and(eq(schema.members.workspaceId, schema.files.workspaceId), eq(schema.members.userId, userId), isNull(schema.members.removedAt)),
          )
          .where(eq(schema.files.id, id))
          .limit(1),
      )
    : Effect.succeed([])
  ).pipe(Effect.flatMap((rows) => (rows[0] ? withBytes(rows[0].file) : Effect.fail(new NotFound({ what: "file", id })))));
