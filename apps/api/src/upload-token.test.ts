import { describe, expect, it } from "vitest";
import { signUploadToken, UPLOAD_LINK_SECONDS, verifyUploadToken } from "./upload-token.ts";

const SECRET = "s".repeat(32);
const signedAt = Date.UTC(2026, 11, 11, 12, 0, 0);
const payload = {
  f: "0b8a6f3e-8a43-4d6b-9b8e-3c1f4a0e2d11",
  w: "5c0d2e1a-7f62-4b3e-8d4c-2a9e6f1b0c33",
  m: "9e4f1a2b-3c5d-4e6f-8a7b-1c2d3e4f5a66",
  n: "team-desktop.png",
  a: "Team page",
  e: signedAt / 1000 + UPLOAD_LINK_SECONDS,
};

/** The token with one character changed at `index`, to another valid base64url character. */
const flip = (token: string, index: number) => token.slice(0, index) + (token[index] === "A" ? "B" : "A") + token.slice(index + 1);

describe("upload token", () => {
  it("gives back what it was signed with", () => {
    expect(verifyUploadToken(SECRET, signUploadToken(SECRET, payload), signedAt)).toEqual({ ok: payload });
  });

  it("cuts the file name to 200 and the alt text to 300 characters", () => {
    const verified = verifyUploadToken(SECRET, signUploadToken(SECRET, { ...payload, n: "x".repeat(500), a: "y".repeat(500) }), signedAt);
    expect("ok" in verified && [verified.ok.n.length, verified.ok.a.length]).toEqual([200, 300]);
  });

  // R3
  it("expires 15 minutes after signing", () => {
    const token = signUploadToken(SECRET, payload);
    expect(verifyUploadToken(SECRET, token, signedAt + 900_000)).toHaveProperty("ok");
    expect(verifyUploadToken(SECRET, token, signedAt + 901_000)).toEqual({ expired: true });
  });

  // R11
  it("refuses a token with any character of its payload or signature changed", () => {
    const token = signUploadToken(SECRET, payload);
    const dot = token.indexOf(".");
    for (const index of [0, dot - 1, dot + 1, token.length - 1]) {
      expect(verifyUploadToken(SECRET, flip(token, index), signedAt)).toEqual({ invalid: true });
    }
  });

  it("refuses a token signed with another secret, or not a token at all", () => {
    expect(verifyUploadToken(SECRET, signUploadToken("t".repeat(32), payload), signedAt)).toEqual({ invalid: true });
    for (const junk of ["", "abc", "a.b", "a.b.c", `${signUploadToken(SECRET, payload)}.x`]) {
      expect(verifyUploadToken(SECRET, junk, signedAt)).toEqual({ invalid: true });
    }
  });
});
