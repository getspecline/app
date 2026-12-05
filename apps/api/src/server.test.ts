import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import { MIGRATIONS } from "@specline/core/migrate";
import { emptyDatabase } from "@specline/core/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Mail } from "./mailer.ts";
import { serverLayer } from "./server.ts";

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });

// A browser navigation: the web app's fallback answers only requests that accept HTML.
const html = { accept: "text/html" };

// Created first so its drop runs last: after-hooks run in reverse order, after the server stops.
const databaseUrl = await emptyDatabase();
let base = "";
let fiber: Fiber.Fiber<unknown, unknown>;
// Emails the server sends, newest last; nothing goes over the network.
const sent: Mail[] = [];
const mailer = { send: async (mail: Mail) => void sent.push(mail) };

beforeAll(async () => {
  const webDir = await mkdtemp(join(tmpdir(), "specline-web-"));
  await writeFile(join(webDir, "index.html"), "<!doctype html><title>specline</title>");
  const port = await freePort();
  base = `http://localhost:${port}`;
  const config = {
    port,
    databaseUrl,
    webDir,
    migrationsDir: MIGRATIONS,
    demoSignIn: false,
    mail: null,
    auth: { baseURL: base, secret: "s".repeat(32), trustUnverifiedEmails: false },
  };
  fiber = Effect.runFork(Layer.launch(serverLayer(config, mailer)));
  for (let i = 0; i < 100; i++) {
    const ok = await fetch(`${base}/healthz`).then((r) => r.ok, () => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not become healthy");
});

afterAll(() => Effect.runPromise(Fiber.interrupt(fiber)));

describe("server", () => {
  it("is healthy once migrated", async () => {
    expect(await fetch(`${base}/healthz`).then((r) => r.text())).toBe("ok");
  });

  it("serves the web app for client-side routes", async () => {
    const response = await fetch(`${base}/acme/specs/123`, { headers: html });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("<title>specline</title>");
  });

  it("does not answer unknown API paths with the web app", async () => {
    expect((await fetch(`${base}/api/nope`, { headers: html })).status).toBe(404);
  });

  it("signs a person up and knows them afterwards", async () => {
    const signUp = await fetch(`${base}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ email: "ada@example.com", password: "correct horse battery", name: "Ada" }),
    });
    expect(signUp.status).toBe(200);
    const cookie = signUp.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const me = await fetch(`${base}/api/me`, { headers: { cookie } });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ name: "Ada", email: "ada@example.com", workspaces: [] });
  });

  it("reports demo sign-in as off", async () => {
    expect(await fetch(`${base}/api/demo`).then((r) => r.json())).toEqual({ enabled: false });
  });
});
