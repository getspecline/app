import { type Actor, InvalidInput, NotFound } from "@specline/contract";
import { and, eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { query, schema } from "./db/index.ts";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const FILE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

/**
 * Stores a screenshot or photo a spec embeds and returns its id. Raster images only, up to 5 MB:
 * diagrams are written as Mermaid definitions in the spec, never uploaded as pictures.
 */
export const saveFile = (actor: Actor, input: { filename: string; contentType?: string; bytes: Uint8Array }) =>
  Effect.gen(function* () {
    const extension = input.filename.toLowerCase().split(".").pop() ?? "";
    const contentType = input.contentType ?? FILE_TYPES[extension];
    if (!contentType || !Object.values(FILE_TYPES).includes(contentType)) {
      return yield* new InvalidInput({
        reason: `Only screenshots and photos can be uploaded (${Object.keys(FILE_TYPES).join(", ")}). Write diagrams as a mermaid code block in the spec instead.`,
      });
    }
    if (input.bytes.byteLength === 0) return yield* new InvalidInput({ reason: "The file is empty." });
    if (input.bytes.byteLength > MAX_FILE_BYTES) return yield* new InvalidInput({ reason: "Files can be at most 5 MB." });
    const [row] = yield* query((db) =>
      db
        .insert(schema.files)
        .values({
          workspaceId: actor.workspaceId,
          filename: input.filename.slice(0, 200),
          contentType,
          size: input.bytes.byteLength,
          bytes: input.bytes,
          uploadedBy: actor.memberId,
          viaAgent: actor.viaAgent,
        })
        .returning({ id: schema.files.id }),
    );
    return { id: row!.id, url: `/files/${row!.id}`, contentType };
  });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A file of the actor's workspace. One elsewhere, or a malformed id, is not found. */
export const getFile = (actor: Actor, id: string) =>
  (UUID.test(id)
    ? query((db) => db.select().from(schema.files).where(and(eq(schema.files.id, id), eq(schema.files.workspaceId, actor.workspaceId))))
    : Effect.succeed([])
  ).pipe(Effect.flatMap((rows) => (rows[0] ? Effect.succeed(rows[0]) : Effect.fail(new NotFound({ what: "file", id })))));
