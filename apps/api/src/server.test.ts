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

const json = { "content-type": "application/json" };

/** Signs a person up; answers their session cookie. */
const signUp = async (email: string, name: string, password = "correct horse battery") => {
  const response = await fetch(`${base}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { ...json, origin: base },
    body: JSON.stringify({ email, password, name }),
  });
  expect(response.status).toBe(200);
  return response.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
};

const me = (cookie: string) => fetch(`${base}/api/me`, { headers: { cookie } }).then((r) => r.json());

/** The link in the nth email to this address, waiting for it: the server sends some in the background. */
const linkTo = async (email: string, nth = 1) => {
  for (let i = 0; i < 50; i++) {
    const link = sent.filter((m) => m.to === email)[nth - 1]?.text.match(/https?:\/\/\S+/)?.[0];
    if (link) return link;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`no link ${nth} mailed to ${email}`);
};

/** A new account with a workspace of its own, as its admin. */
const workspaceAdmin = async (email: string, name: string) => {
  const cookie = await signUp(email, name);
  const created = await fetch(`${base}/api/workspaces`, { method: "POST", headers: { ...json, cookie }, body: JSON.stringify({ name: `${name}'s` }) });
  const { workspace } = (await created.json()) as { workspace: { slug: string } };
  const invite = async (email: string, name: string) => {
    const invited = await fetch(`${base}/api/team`, {
      method: "POST",
      headers: { ...json, cookie, "x-specline-workspace": workspace.slug },
      body: JSON.stringify({ email, name, role: "member" }),
    });
    expect(invited.status).toBe(200);
  };
  return { slug: workspace.slug, invite };
};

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

  it("verifies an email address through the link it mails", async () => {
    const cookie = await signUp("grace@example.com", "Grace");
    const link = await linkTo("grace@example.com");
    expect(sent.filter((m) => m.to === "grace@example.com")).toHaveLength(1);
    expect(await me(cookie)).toMatchObject({ emailVerified: false });
    // Followed where Grace is signed in: back into the app.
    const followed = await fetch(link, { headers: { cookie }, redirect: "manual" });
    expect(followed.status).toBe(302);
    expect(followed.headers.get("location")).toBe("/");
    expect(await me(cookie)).toMatchObject({ emailVerified: true });
  });

  it("verifies only for the account's own session", async () => {
    // Anyone can sign up with someone else's address; following the link must not prove it for them.
    const { invite, slug } = await workspaceAdmin("kim@example.com", "Kim");
    await invite("joan@example.com", "Joan");
    const joan = await signUp("joan@example.com", "Joan");
    const link = await linkTo("joan@example.com");
    const other = await signUp("otto@example.com", "Otto");
    for (const cookie of [undefined, other]) {
      const followed = await fetch(link, { headers: cookie ? { cookie } : {}, redirect: "manual" });
      // To sign-in, which comes back to the link afterwards.
      const landing = new URL(followed.headers.get("location") ?? "", base);
      expect(landing.pathname).toBe("/login");
      expect(landing.searchParams.get("next")).toBe(link.slice(base.length));
      expect(await me(joan)).toMatchObject({ emailVerified: false, workspaces: [] });
    }
    await fetch(link, { headers: { cookie: joan }, redirect: "manual" });
    expect(await me(joan)).toMatchObject({ emailVerified: true, workspaces: [{ workspace: { slug } }] });
  });

  it("joins an invited workspace once the address is verified", async () => {
    const { invite, slug } = await workspaceAdmin("lin@example.com", "Lin");
    await invite("bob@example.com", "Bob");
    const bob = await signUp("bob@example.com", "Bob");
    expect(await me(bob)).toMatchObject({ emailVerified: false, workspaces: [] });
    await fetch(await linkTo("bob@example.com"), { headers: { cookie: bob }, redirect: "manual" });
    expect(await me(bob)).toMatchObject({ emailVerified: true, workspaces: [{ workspace: { slug } }] });
  });

  it("reports demo sign-in as off", async () => {
    expect(await fetch(`${base}/api/demo`).then((r) => r.json())).toEqual({ enabled: false });
  });
});
