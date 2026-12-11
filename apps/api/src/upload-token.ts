import { createHmac, timingSafeEqual } from "node:crypto";

/** How long an upload link takes a file. The stored image never expires. */
export const UPLOAD_LINK_SECONDS = 15 * 60;

/** What an upload link carries: everything about the pending upload, so nothing is stored until the file arrives. */
export interface UploadToken {
  /** The id the file will get: a second upload with the same link hits the primary key. */
  f: string;
  /** Workspace. */
  w: string;
  /** Member the agent works for. */
  m: string;
  /** File name, which sets the type. */
  n: string;
  /** Alt text for the Markdown. */
  a: string;
  /** Expiry, seconds since epoch. */
  e: number;
}

export type VerifiedUploadToken = { ok: UploadToken } | { expired: true } | { invalid: true };

/** A key of its own, derived from the auth secret, so a link's signature means nothing to auth and back. */
const keyOf = (secret: string) => createHmac("sha256", secret).update("specline-upload-link").digest();

const mac = (secret: string, data: string) => createHmac("sha256", keyOf(secret)).update(data).digest();

/** `base64url(JSON(payload)).base64url(HMAC)`. The file name and alt text are cut to 200 and 300 characters. */
export const signUploadToken = (secret: string, payload: UploadToken) => {
  const body = Buffer.from(JSON.stringify({ ...payload, n: payload.n.slice(0, 200), a: payload.a.slice(0, 300) })).toString("base64url");
  return `${body}.${mac(secret, body).toString("base64url")}`;
};

const isPayload = (value: unknown): value is UploadToken => {
  const p = value as Record<string, unknown> | null;
  return (
    typeof p === "object" &&
    p !== null &&
    ["f", "w", "m", "n", "a"].every((k) => typeof p[k] === "string") &&
    typeof p.e === "number"
  );
};

/** Checks the signature first, then the expiry against `now` (milliseconds). */
export const verifyUploadToken = (secret: string, token: string, now: number): VerifiedUploadToken => {
  const [body, signature, ...rest] = token.split(".");
  if (!body || !signature || rest.length) return { invalid: true };
  const expected = mac(secret, body);
  const given = Buffer.from(signature, "base64url");
  // Re-encoding catches a changed last character that decodes to the same bytes.
  if (given.length !== expected.length || given.toString("base64url") !== signature || !timingSafeEqual(given, expected)) return { invalid: true };
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { invalid: true };
  }
  if (!isPayload(payload)) return { invalid: true };
  if (now / 1000 > payload.e) return { expired: true };
  return { ok: payload };
};
