import { describe, expect, it } from "vitest";
import { ConfigProblems, readConfig } from "./config.ts";

const defaults = { webDir: "/web", migrationsDir: "/migrations" };
const secret = "x".repeat(32);
const valid = { DATABASE_URL: "postgres://a@b/c", BASE_URL: "https://specs.example.com", BETTER_AUTH_SECRET: secret };

describe("readConfig", () => {
  it("reads a minimal install", () => {
    expect(readConfig(valid, defaults)).toMatchObject({
      port: 3000,
      databaseUrl: valid.DATABASE_URL,
      webDir: "/web",
      migrationsDir: "/migrations",
      demoSignIn: false,
      auth: { baseURL: "https://specs.example.com", secret, trustUnverifiedEmails: false },
    });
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
});
