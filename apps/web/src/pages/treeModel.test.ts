import { expect, it } from "vitest";
import type { KnowledgeItem } from "@specline/contract";
import { knowledgeTree } from "./treeModel";

const node = (slug: string, parentSlug: string | null, relatedSlugs: string[] = []): KnowledgeItem =>
  ({ slug, parentSlug, title: slug, relatedSlugs, number: 1, latest: 1, updatedAt: "2026-01-01T00:00:00Z", kind: "feature" });
const tree = knowledgeTree([node("assignments", "roles", ["audit"]), node("roles", "access"), node("audit", null), node("access", null)]);

it("reconstructs out-of-order subtrees and keeps the full path in search", () => {
  expect(tree.ancestors("assignments").map(n => n.slug)).toEqual(["access", "roles"]);
  expect(tree.search("ASSIGN")).toEqual(new Set(["access", "roles", "assignments"]));
  expect(tree.children.get(null)?.map(n => n.slug)).toEqual(["audit", "access"]);
  expect(tree.search("missing").size).toBe(0);
});

it("shows incoming and outgoing links without a second tree node", () => {
  expect(tree.related("audit").map(n => n.slug)).toEqual(["assignments"]);
  expect(tree.related("assignments").map(n => n.slug)).toEqual(["audit"]);
  expect(tree.children.has("audit")).toBe(false);
});
