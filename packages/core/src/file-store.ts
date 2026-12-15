import { NotFound, StorageUnavailable } from "@specline/contract";
import { AwsClient } from "aws4fetch";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";

/** Where file bytes go when the install has a bucket. Without one, they stay in the `files` table. */
export interface FileStore {
  put(key: string, bytes: Uint8Array, contentType: string): Effect.Effect<void, StorageUnavailable>;
  get(key: string): Effect.Effect<Uint8Array, StorageUnavailable | NotFound>;
  delete(key: string): Effect.Effect<void, StorageUnavailable>;
}

/** The install's bucket, or null to keep file bytes in Postgres (the default). */
export const FileStorage = Context.Reference<FileStore | null>("specline/FileStorage", { defaultValue: () => null });

/** One prefix per workspace, one object per file. */
export const fileKey = (workspaceId: string, fileId: string) => `workspaces/${workspaceId}/files/${fileId}`;

/** An S3-compatible bucket: Cloudflare R2, AWS S3, MinIO. */
export interface S3Settings {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
}

const TIMEOUT_MS = 15_000;
/** aws4fetch retries 5xx and 429 answers with backoff; its default of 10 keeps a request waiting for most of a minute. */
const RETRIES = 2;

/**
 * A private S3-compatible bucket, addressed path-style (`<endpoint>/<bucket>/<key>`). Failures name only
 * the operation and status: the endpoint, bucket and key never reach a response or a log line.
 */
export const s3FileStore = (settings: S3Settings): FileStore => {
  const client = new AwsClient({
    accessKeyId: settings.accessKeyId,
    secretAccessKey: settings.secretAccessKey,
    service: "s3",
    region: settings.region,
    retries: RETRIES,
  });
  const base = `${settings.endpoint.replace(/\/+$/, "")}/${encodeURIComponent(settings.bucket)}`;
  const send = (operation: string, key: string, init: RequestInit) =>
    Effect.tryPromise({
      try: () => client.fetch(`${base}/${key}`, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) }),
      catch: () => new StorageUnavailable({ operation }),
    });
  const fail = (operation: string, status: number) =>
    Effect.logError(`file storage: ${operation} answered ${status}`).pipe(Effect.andThen(Effect.fail(new StorageUnavailable({ operation }))));

  return {
    put: (key, bytes, contentType) =>
      Effect.flatMap(send("put", key, { method: "PUT", body: bytes as Uint8Array<ArrayBuffer>, headers: { "content-type": contentType } }), (response) =>
        response.ok ? Effect.promise(() => response.body?.cancel() ?? Promise.resolve()) : fail("put", response.status),
      ),
    get: (key) =>
      Effect.flatMap(send("get", key, { method: "GET" }), (response): Effect.Effect<Uint8Array, StorageUnavailable | NotFound> => {
        if (response.status === 404) return Effect.fail(new NotFound({ what: "stored file", id: key.split("/").pop() ?? "" }));
        if (!response.ok) return fail("get", response.status);
        return Effect.tryPromise({
          try: async () => new Uint8Array(await response.arrayBuffer()),
          catch: () => new StorageUnavailable({ operation: "get" }),
        });
      }),
    delete: (key) =>
      Effect.flatMap(send("delete", key, { method: "DELETE" }), (response) =>
        // S3 answers 204 for a delete, also for a key that is already gone.
        response.ok || response.status === 404 ? Effect.void : fail("delete", response.status),
      ),
  };
};
