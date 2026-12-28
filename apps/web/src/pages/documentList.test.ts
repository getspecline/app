import type { DocumentSummary } from "@specline/contract";
import { expect, it } from "vitest";
import { documentList } from "./documentList";

function doc(id: string, parentId: string | null, fields: Partial<DocumentSummary> = {}): DocumentSummary {
  return {
    id, parentId, slug: id, title: id, summary: "", type: "spec", status: "draft",
    owner: { id: "owner", name: "Sam" }, assignee: null, tags: [], waitingForMe: false,
    path: [], changedAt: "2026-01-01", changedViaAgent: false, writing: null, activity: null,
    priority: null, dueDate: null, reviewers: [], openThreads: 0, ...fields,
  };
}
const root = doc("Payments", null);
const child = doc("Transfers", root.id);
const leaf = doc("ACH", child.id, { summary: "Verify ownership", tags: ["Banking"], waitingForMe: true, status: "in_review" });
const other = doc("Cards", root.id, { type: "research" });
const docs = [leaf, child, root, other];

it("retains the parent path only in the tree and excludes unrelated siblings", () => {
  const result = documentList(docs, "  OWNERSHIP ", false);
  expect(result.matches).toEqual([leaf]);
  expect(result.children.get(null)).toEqual([root]);
  expect(result.children.get(root.id)).toEqual([child]);
  expect(result.children.get(child.id)).toEqual([leaf]);
});

it("combines the personal review filter with tag, status and type search", () => {
  expect(documentList(docs, "banking", true).matches).toEqual([leaf]);
  expect(documentList(docs, "in review", false).matches).toEqual([leaf]);
  expect(documentList(docs, "research", true).matches).toEqual([]);
  expect(documentList(docs, "research", false).matches).toEqual([other]);
});

it("sorts siblings by title and shows orphaned documents at the root", () => {
  expect(documentList(docs, "", false).children.get(root.id)).toEqual([other, child]);
  expect(documentList([child], "", false).children.get(null)).toEqual([child]);
});
