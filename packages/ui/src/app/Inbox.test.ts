import type { Notification } from "@specline/contract";
import { describe, expect, it } from "vitest";
import { notificationText } from "./Inbox";

const base: Notification = {
  id: "n1",
  kind: "changes_requested",
  document: { id: "d1", slug: "permissioning", title: "Permissioning" },
  threadId: null,
  commentId: null,
  actor: { id: "m1", name: "Ada" },
  viaAgent: false,
  clientName: null,
  createdAt: "2026-11-27T10:00:00.000Z",
  readAt: null,
};

describe("notificationText", () => {
  it("says who did what to which spec", () => {
    expect(notificationText(base)).toBe("Ada requested changes on Permissioning");
    expect(notificationText({ ...base, kind: "review_requested" })).toBe("Ada asked you to review Permissioning");
    expect(notificationText({ ...base, kind: "resolved" })).toBe("Ada resolved your comment on Permissioning");
    expect(notificationText({ ...base, kind: "rejected" })).toBe("Ada rejected Permissioning");
    expect(notificationText({ ...base, kind: "reopened" })).toBe("Ada reopened Permissioning");
    expect(notificationText({ ...base, kind: "mentioned" })).toBe("Ada mentioned you on Permissioning");
  });

  it("names the agent and the person it acted for", () => {
    expect(notificationText({ ...base, kind: "thread_started", viaAgent: true, clientName: "Claude Code" })).toBe("Claude Code (for Ada) commented on Permissioning");
  });
});
