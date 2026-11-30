import type { Actor } from "@specline/contract";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { beforeAll, describe, expect, it } from "vitest";
import { connectedAgents, disconnectAgent, disconnectMemberAgent, everConnectedAgent, renameAgent } from "./agents.ts";
import { deleteComment, listThreads, reply, setResolved, startThread, toggleReaction } from "./comments.ts";
import { oauthClient, oauthConsent, user } from "./db/auth-schema.ts";
import { query } from "./db/index.ts";
import {
  createDocument,
  decide,
  getDocument,
  getTree,
  listDocuments,
  rejectDocument,
  reopenDocument,
  reportProgress,
  requestReview,
  searchDocuments,
  submitRevision,
  withdrawReview,
} from "./documents.ts";
import { getFile, saveFile } from "./files.ts";
import { changeRole, inviteMember, listMembers, listTeam, removeMember } from "./members.ts";
import { listNotifications, markNotificationRead, notify } from "./notifications.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();

/** Acme's admin, who owns everything made here. */
let ana: Actor;
/** Acme's second member. */
let aki: Actor;
/** An admin of another workspace, Bolt. */
let bo: Actor;

let slug: string;
let documentId: string;
let threadId: string;
let commentId: string;
let fileId: string;

const spec = (title: string) => `---
title: ${title}
---

# Overview
Transfers above the limit wait for approval, says the zebrafinch.
`;

const tag = async <A, E>(effect: Effect.Effect<A, E, any>) => {
  const exit = await db.exit(effect);
  if (Exit.isSuccess(exit)) return "ok";
  const reason = exit.cause.reasons.find((r) => r._tag === "Fail");
  return reason && "error" in reason ? (reason.error as { _tag: string })._tag : "defect";
};

beforeAll(async () => {
  const acme = await db.run(testWorkspace("acme"));
  const bolt = await db.run(testWorkspace("bolt"));
  ana = await db.run(testMember(acme.id, { email: "ana@acme.example", name: "Ana", role: "admin", userId: "user-ana" }));
  aki = await db.run(testMember(acme.id, { email: "aki@acme.example", name: "Aki", userId: "user-aki" }));
  bo = await db.run(testMember(bolt.id, { email: "bo@bolt.example", name: "Bo", role: "admin", userId: "user-bo" }));

  const doc = await db.run(createDocument(ana, spec("Approval limits")));
  slug = doc.slug;
  documentId = doc.id;
  const thread = await db.run(startThread(aki, slug, { part: "design", section: "overview", body: "Per day?" }));
  threadId = thread.id;
  commentId = thread.comments[0]!.id;
  fileId = (await db.run(saveFile(ana, { filename: "shot.png", bytes: new Uint8Array([1, 2, 3]) }))).id;

  // Aki has an agent connected.
  const now = new Date();
  await db.run(
    query(async (d) => {
      await d.insert(user).values({ id: "user-aki", name: "Aki", email: "aki@acme.example" });
      await d.insert(oauthClient).values({ id: "c-aki", clientId: "c-aki", name: "Claude Code", redirectUris: ["http://127.0.0.1/cb"] });
      await d.insert(oauthConsent).values({ id: "consent-aki", clientId: "c-aki", userId: "user-aki", scopes: ["openid"], createdAt: now, updatedAt: now });
    }),
  );
});

describe("another workspace's documents", () => {
  it("are not listed, found, searched or in the tree", async () => {
    expect(await db.run(listDocuments(bo))).toEqual([]);
    expect(await db.run(getTree(bo))).toEqual([]);
    expect(await db.run(searchDocuments(bo, "zebrafinch"))).toEqual([]);
    expect(await tag(getDocument(bo, slug))).toBe("NotFound");
    expect(await tag(getDocument(bo, documentId))).toBe("NotFound");
    expect(await tag(getTree(bo, slug))).toBe("NotFound");
  });

  it("cannot be revised, reviewed, moved or reported on", async () => {
    expect(await tag(submitRevision(bo, slug, spec("Hijacked")))).toBe("NotFound");
    expect(await tag(requestReview(bo, slug, []))).toBe("NotFound");
    expect(await tag(decide(bo, slug, "approved"))).toBe("NotFound");
    expect(await tag(withdrawReview(bo, slug))).toBe("NotFound");
    expect(await tag(rejectDocument(bo, slug))).toBe("NotFound");
    expect(await tag(reopenDocument(bo, slug))).toBe("NotFound");
    expect(await tag(reportProgress(bo, slug, "peeking"))).toBe("NotFound");
    expect((await db.run(getDocument(ana, slug))).document.title).toBe("Approval limits");
  });

  it("cannot be named as a parent from another workspace", async () => {
    const child = `---\ntitle: Stowaway\nparent: ${slug}\n---\n\n# Overview\nUnder someone else's.\n`;
    expect(await tag(createDocument(bo, child))).toBe("InvalidSpecFile");
  });

  it("can share a slug and a parent name without touching each other", async () => {
    const theirs = await db.run(createDocument(bo, spec("Approval limits")));
    expect(theirs.slug).toBe(slug);
    expect((await db.run(listDocuments(bo))).map((d) => d.id)).toEqual([theirs.id]);
    // A parent is looked up in the writer's own workspace only.
    const child = `---\ntitle: Child\nparent: ${slug}\n---\n\n# Overview\nUnder the parent.\n`;
    const made = await db.run(createDocument(bo, child));
    expect((await db.run(getDocument(bo, made.id))).document.parentId).toBe(theirs.id);
    // Acme's document is untouched and still alone in Acme.
    expect((await db.run(listDocuments(ana))).map((d) => d.id)).toEqual([documentId]);
    expect((await db.run(getTree(ana))).map((d) => d.id)).toEqual([documentId]);
    expect((await db.run(searchDocuments(ana, "zebrafinch"))).map((h) => h.document.id)).toEqual([documentId]);
  });
});

describe("another workspace's comments", () => {
  it("cannot be read, answered, resolved, reacted to or deleted", async () => {
    expect(await tag(listThreads(bo, documentId))).toBe("NotFound");
    expect(await tag(startThread(bo, documentId, { part: "design", section: "overview", body: "Hello" }))).toBe("NotFound");
    expect(await tag(reply(bo, threadId, "Hello"))).toBe("NotFound");
    expect(await tag(setResolved(bo, threadId, true))).toBe("NotFound");
    expect(await tag(toggleReaction(bo, commentId, "👍"))).toBe("NotFound");
    expect(await tag(deleteComment(bo, commentId))).toBe("NotFound");
    expect(await db.run(listThreads(ana, slug, { revision: "latest" }))).toHaveLength(1);
  });

  it("cannot mention or ask review of someone from another workspace", async () => {
    expect(await tag(startThread(ana, slug, { part: "design", section: "overview", body: `<@${bo.memberId}> hello` }))).toBe("InvalidInput");
    expect(await tag(reply(ana, threadId, `<@${bo.memberId}> hello`))).toBe("InvalidInput");
    expect(await tag(requestReview(ana, slug, [bo.memberId]))).toBe("NotFound");
    expect(await tag(requestReview(ana, slug, ["bo@bolt.example"]))).toBe("NotFound");
  });
});

describe("another workspace's people, files and notifications", () => {
  it("are not listed, and cannot be changed", async () => {
    expect((await db.run(listMembers(bo))).map((m) => m.name)).toEqual(["Bo"]);
    expect((await db.run(listTeam(bo))).map((m) => m.name)).toEqual(["Bo"]);
    expect(await tag(changeRole(bo, aki.memberId, "admin"))).toBe("NotFound");
    expect(await tag(removeMember(bo, aki.memberId))).toBe("NotFound");
    expect(await db.run(connectedAgents(bo))).toEqual([]);
  });

  it("lets the same email be invited to both, as separate people", async () => {
    const invited = await db.run(inviteMember(bo, { email: "ana@acme.example", name: "Ana at Bolt", role: "member" }));
    expect(invited.id).not.toBe(ana.memberId);
    expect((await db.run(listTeam(ana))).map((m) => m.name).sort()).toEqual(["Aki", "Ana"]);
  });

  it("keeps the last-admin rule per workspace", async () => {
    // Bo is Bolt's only admin; Acme having an admin does not help.
    expect(await tag(removeMember(bo, bo.memberId))).toBe("NotAllowed");
  });

  it("hides files and notifications", async () => {
    expect(await tag(getFile(bo, fileId))).toBe("NotFound");
    expect((await db.run(getFile(aki, fileId))).filename).toBe("shot.png");
    const [n] = (await db.run(listNotifications(ana))).notifications;
    expect(n).toBeDefined();
    expect(await tag(markNotificationRead(bo, n!.id))).toBe("NotFound");
  });

  it("never notifies someone in another workspace", async () => {
    await db.run(notify(ana, [bo.memberId], { kind: "thread_started", documentId }));
    expect((await db.run(listNotifications(bo))).notifications).toEqual([]);
  });
});

describe("another workspace's agents", () => {
  it("are not listed, renamed or disconnected", async () => {
    expect((await db.run(connectedAgents(aki))).map((a) => a.clientId)).toEqual(["c-aki"]);
    expect((await db.run(listTeam(bo))).flatMap((m) => m.agents)).toEqual([]);
    expect(await tag(disconnectMemberAgent(bo, aki.memberId, "c-aki"))).toBe("NotFound");
    expect(await tag(disconnectAgent(bo, "c-aki"))).toBe("NotFound");
    expect(await tag(renameAgent(bo, "c-aki", "Mine now"))).toBe("NotFound");
    expect(await db.run(everConnectedAgent(bo))).toBe(false);
    expect((await db.run(connectedAgents(aki))).map((a) => a.name)).toEqual(["Claude Code"]);
  });
});
