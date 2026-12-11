import type { Actor } from "@specline/contract";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { agentMembers, connectedAgents, disconnectAgent, disconnectMemberAgent, everConnectedAgent, renameAgent } from "./agents.ts";
import { deleteComment, listThreads, reply, setResolved, startThread, toggleReaction } from "./comments.ts";
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken, user } from "./db/auth-schema.ts";
import { query, schema } from "./db/index.ts";
import {
  createDocument,
  decide,
  getDocument,
  getTree,
  listDocuments,
  rejectDocument,
  reopenDocument,
  requestReview,
  searchDocuments,
  submitRevision,
  withdrawReview,
} from "./documents.ts";
import { reportProgress } from "./writing.ts";
import { getFile, getFileFor, saveFile } from "./files.ts";
import { IMAGES } from "./test/images.ts";
import { changeRole, inviteMember, listMembers, listTeam, removeMember } from "./members.ts";
import { listNotifications, markAllNotificationsRead, markNotificationRead, notify } from "./notifications.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();

/** Acme's admin, who owns everything made here. */
let ana: Actor;
/** Acme's second member. */
let aki: Actor;
/** An admin of another workspace, Bolt. */
let bo: Actor;
let boltId: string;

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
  boltId = bolt.id;
  bo = await db.run(testMember(bolt.id, { email: "bo@bolt.example", name: "Bo", role: "admin", userId: "user-bo" }));

  const doc = await db.run(createDocument(ana, spec("Approval limits")));
  slug = doc.slug;
  documentId = doc.id;
  const thread = await db.run(startThread(aki, slug, { part: "design", section: "overview", body: "Per day?" }));
  threadId = thread.id;
  commentId = thread.comments[0]!.id;
  fileId = (await db.run(saveFile(ana, { filename: "shot.png", bytes: IMAGES.png }))).id;

  // Aki has an agent connected in Acme.
  const now = new Date();
  const later = new Date(Date.now() + 3600_000);
  await db.run(
    query(async (d) => {
      await d.insert(user).values({ id: "user-aki", name: "Aki", email: "aki@acme.example" });
      await d.insert(oauthClient).values({ id: "c-aki", clientId: "c-aki", name: "Claude Code", redirectUris: ["http://127.0.0.1/cb"] });
      await d.insert(oauthConsent).values({ id: "consent-aki", clientId: "c-aki", userId: "user-aki", scopes: ["openid"], createdAt: now, updatedAt: now });
      await d.insert(oauthRefreshToken).values({ id: "r-aki", token: "r-aki", clientId: "c-aki", userId: "user-aki", expiresAt: later, createdAt: now, scopes: ["openid"] });
      await d.insert(oauthAccessToken).values({ id: "a-aki", token: "a-aki", clientId: "c-aki", userId: "user-aki", expiresAt: later, createdAt: now, scopes: ["openid"] });
      await d.insert(schema.agentAccess).values({ userId: "user-aki", clientId: "c-aki", allWorkspaces: false });
      await d.insert(schema.agentWorkspaces).values({ userId: "user-aki", clientId: "c-aki", memberId: aki.memberId });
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

  it("with the same slug in both, act on the actor's own document only", async () => {
    const theirs = await db.run(getDocument(bo, slug));
    expect(theirs.document.id).not.toBe(documentId);
    await db.run(submitRevision(bo, slug, spec("Bolt's limits")));
    expect((await db.run(getDocument(bo, slug))).document.title).toBe("Bolt's limits");
    expect((await db.run(getDocument(ana, slug))).document.title).toBe("Approval limits");
    const thread = await db.run(startThread(bo, slug, { part: "design", section: "overview", body: "Bolt's question" }));
    expect((await db.run(listThreads(bo, slug, { revision: "latest" }))).map((t) => t.id)).toEqual([thread.id]);
    expect((await db.run(listThreads(ana, slug, { revision: "latest" }))).map((t) => t.id)).toEqual([threadId]);
    await db.run(rejectDocument(bo, slug));
    expect((await db.run(getDocument(bo, slug))).document.status).toBe("rejected");
    expect((await db.run(getDocument(ana, slug))).document.status).not.toBe("rejected");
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
    expect(await tag(markNotificationRead(bo, "not-a-uuid"))).toBe("NotFound");
    expect(await tag(getFile(bo, "not-a-uuid"))).toBe("NotFound");
    // By account, as a file URL is opened: another workspace's account cannot, a member's can.
    expect(await tag(getFileFor("user-bo", fileId))).toBe("NotFound");
    expect((await db.run(getFileFor("user-aki", fileId))).filename).toBe("shot.png");
    expect(await tag(reply(bo, "not-a-uuid", "Hello"))).toBe("NotFound");
  });

  it("listing and marking all read in one workspace leave the other's unread", async () => {
    const unread = (await db.run(listNotifications(ana))).unread;
    expect(unread).toBeGreaterThan(0);
    expect((await db.run(listNotifications(bo))).notifications.map((x) => x.document.id)).not.toContain(documentId);
    await db.run(markAllNotificationsRead(bo));
    const after = await db.run(listNotifications(ana));
    expect(after.unread).toBe(unread);
    expect(after.notifications.every((x) => x.readAt === null)).toBe(true);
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

  describe("of someone whose account is in both workspaces", () => {
    /** Aki's own account, also a member of Bolt. */
    let akiAtBolt: Actor;
    const agentIntact = async () => {
      const consents = await db.run(query((d) => d.select().from(oauthConsent).where(eq(oauthConsent.id, "consent-aki"))));
      expect(consents).toHaveLength(1);
      for (const table of [oauthRefreshToken, oauthAccessToken]) {
        const [token] = await db.run(query((d) => d.select().from(table).where(and(eq(table.userId, "user-aki"), eq(table.clientId, "c-aki")))));
        expect(token!.revoked).toBeNull();
      }
      expect(await db.run(agentMembers("user-aki", "c-aki"))).toEqual([expect.objectContaining({ workspaceId: aki.workspaceId, memberId: aki.memberId })]);
      expect((await db.run(connectedAgents(aki))).map((a) => a.clientId)).toEqual(["c-aki"]);
    };

    beforeAll(async () => {
      akiAtBolt = await db.run(testMember(boltId, { email: "aki@bolt.example", name: "Aki at Bolt", userId: "user-aki" }));
    });

    it("are not shown in the other workspace", async () => {
      const team = await db.run(listTeam(bo));
      expect(team.find((m) => m.id === akiAtBolt.memberId)?.agents).toEqual([]);
      expect(await db.run(connectedAgents(akiAtBolt))).toEqual([]);
      expect(await db.run(everConnectedAgent(akiAtBolt))).toBe(false);
    });

    it("cannot be renamed or disconnected from the other workspace", async () => {
      expect(await tag(disconnectMemberAgent(bo, akiAtBolt.memberId, "c-aki"))).toBe("NotFound");
      expect(await tag(disconnectAgent(akiAtBolt, "c-aki"))).toBe("NotFound");
      expect(await tag(renameAgent(akiAtBolt, "c-aki", "Mine now"))).toBe("NotFound");
      await agentIntact();
    });

    it("are untouched when the other workspace removes the person", async () => {
      await db.run(removeMember(bo, akiAtBolt.memberId));
      expect(await tag(disconnectMemberAgent(bo, akiAtBolt.memberId, "c-aki"))).toBe("NotFound");
      await agentIntact();
    });
  });
});
