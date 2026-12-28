import { describe, expect, it } from "vitest";
import { ConfigProblems, readConfig } from "./config.ts";

const defaults = { webDir: "/web", migrationsDir: "/migrations" };
const secret = "x".repeat(32);
const valid = { DATABASE_URL: "postgres://a@b/c", BASE_URL: "https://specs.example.com", BETTER_AUTH_SECRET: secret };

describe("readConfig", () => {
  it("scopes short repository names to their workspace", () => {
    const config = readConfig({ ...valid, KNOWLEDGE_GITHUB_REPOS: "abc:one/app,def:two/app" }, defaults);
    expect(config.knowledgeRepos?.get("abc")?.get("app")).toBe("https://github.com/one/app");
    expect(config.knowledgeRepos?.get("def")?.get("app")).toBe("https://github.com/two/app");
    expect(() => readConfig({ ...valid, KNOWLEDGE_GITHUB_REPOS: "abc:one/app,abc:two/app" }, defaults)).toThrow();
  });
  it("reads a minimal install", () => {
    expect(readConfig(valid, defaults)).toMatchObject({
      port: 3000,
      databaseUrl: valid.DATABASE_URL,
      webDir: "/web",
      migrationsDir: "/migrations",
      demoSignIn: false,
      mail: null,
      storage: null,
      auth: { baseURL: "https://specs.example.com", secret, trustUnverifiedEmails: false, google: null },
    });
  });

  const bucket = {
    S3_ENDPOINT: "https://account.r2.cloudflarestorage.com",
    S3_BUCKET: "specline-files",
    S3_ACCESS_KEY_ID: "key-id",
    S3_SECRET_ACCESS_KEY: "key-secret",
  };

  it("reads a bucket for file storage, in region auto unless set", () => {
    expect(readConfig({ ...valid, ...bucket }, defaults).storage).toEqual({
      endpoint: bucket.S3_ENDPOINT,
      bucket: "specline-files",
      accessKeyId: "key-id",
      secretAccessKey: "key-secret",
      region: "auto",
    });
    expect(readConfig({ ...valid, ...bucket, S3_REGION: "eu-central-1" }, defaults).storage?.region).toBe("eu-central-1");
  });

  it("names every missing bucket setting when only some are set", () => {
    expect(() => readConfig({ ...valid, S3_BUCKET: "specline-files" }, defaults)).toThrow(
      expect.objectContaining({
        problems: [
          "S3_ENDPOINT is required with the other S3_* settings, for file storage in a bucket.",
          "S3_ACCESS_KEY_ID is required with the other S3_* settings, for file storage in a bucket.",
          "S3_SECRET_ACCESS_KEY is required with the other S3_* settings, for file storage in a bucket.",
        ],
      }),
    );
  });

  it("takes a bucket endpoint over https, or plain http on this machine only", () => {
    expect(readConfig({ ...valid, ...bucket, S3_ENDPOINT: "http://localhost:9000" }, defaults).storage?.endpoint).toBe("http://localhost:9000");
    for (const S3_ENDPOINT of ["http://storage.example.com", "storage.example.com"]) {
      expect(() => readConfig({ ...valid, ...bucket, S3_ENDPOINT }, defaults)).toThrow(
        expect.objectContaining({ problems: ["S3_ENDPOINT must be an https URL, e.g. https://<account>.r2.cloudflarestorage.com."] }),
      );
    }
  });

  it("lists every problem at once", () => {
    expect(() => readConfig({ BETTER_AUTH_SECRET: "short", PORT: "nope" }, defaults)).toThrow(
      expect.objectContaining({
        constructor: ConfigProblems,
        problems: [
          "DATABASE_URL is required.",
          "BASE_URL is required, e.g. https://specs.example.com.",
          "BETTER_AUTH_SECRET must be at least 32 characters. Generate one with: openssl rand -base64 32",
          "PORT must be a port number.",
        ],
      }),
    );
  });

  it("refuses a BASE_URL that is not an http(s) URL", () => {
    for (const BASE_URL of ["specs.example.com", "ftp://specs.example.com"]) {
      expect(() => readConfig({ ...valid, BASE_URL }, defaults)).toThrow(
        expect.objectContaining({ problems: ["BASE_URL must be an http(s) URL, e.g. https://specs.example.com."] }),
      );
    }
  });

  it("refuses a PORT that is not plain digits in range", () => {
    for (const PORT of ["", " 80", "1e3", "0x50", "80.5", "0", "65536"]) {
      expect(() => readConfig({ ...valid, PORT }, defaults)).toThrow(expect.objectContaining({ problems: ["PORT must be a port number."] }));
    }
  });

  it("prefers the portless address and honours directory overrides", () => {
    const config = readConfig({ ...valid, PORTLESS_URL: "https://specline.localhost", WEB_DIR: "/w", MIGRATIONS_DIR: "/m", PORT: "1337" }, defaults);
    expect(config).toMatchObject({ port: 1337, webDir: "/w", migrationsDir: "/m", auth: { baseURL: "https://specline.localhost" } });
  });

  it("trusts unverified emails only on localhost", () => {
    expect(readConfig({ ...valid, TRUST_UNVERIFIED_EMAILS: "true" }, defaults).auth.trustUnverifiedEmails).toBe(false);
    expect(readConfig({ ...valid, BASE_URL: "http://localhost:1337", TRUST_UNVERIFIED_EMAILS: "true" }, defaults).auth.trustUnverifiedEmails).toBe(true);
  });

  it("reads SMTP settings", () => {
    const config = readConfig({ ...valid, SMTP_URL: "smtps://user:pass@smtp.example.com", MAIL_FROM: "specline <specs@example.com>" }, defaults);
    expect(config.mail).toEqual({ url: "smtps://user:pass@smtp.example.com", from: "specline <specs@example.com>" });
  });

  it("refuses an SMTP_URL that is not an smtp(s) URL", () => {
    for (const SMTP_URL of ["smtp.example.com", "https://smtp.example.com"]) {
      expect(() => readConfig({ ...valid, SMTP_URL, MAIL_FROM: "specs@example.com" }, defaults)).toThrow(
        expect.objectContaining({ problems: ["SMTP_URL must be an smtp:// or smtps:// URL, e.g. smtps://user:password@smtp.example.com."] }),
      );
    }
  });

  it("reads the Google client", () => {
    const config = readConfig({ ...valid, GOOGLE_CLIENT_ID: "id.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "shh" }, defaults);
    expect(config.auth.google).toEqual({ clientId: "id.apps.googleusercontent.com", clientSecret: "shh" });
  });

  it("needs both Google values or neither", () => {
    for (const half of [{ GOOGLE_CLIENT_ID: "id" }, { GOOGLE_CLIENT_SECRET: "shh" }]) {
      expect(() => readConfig({ ...valid, ...half }, defaults)).toThrow(
        expect.objectContaining({ problems: ["GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET go together: set both for Google sign-in, or neither."] }),
      );
    }
  });

  it("needs MAIL_FROM with SMTP", () => {
    expect(() => readConfig({ ...valid, SMTP_URL: "smtp://smtp.example.com" }, defaults)).toThrow(
      expect.objectContaining({ problems: ["MAIL_FROM is required with SMTP_URL, e.g. specline <specs@example.com>."] }),
    );
  });
});
