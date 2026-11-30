import { type Actor, lintSpec } from "@specline/contract";
import { beforeAll, describe, expect, it } from "vitest";
import { getTree, listDocuments } from "../documents.ts";
import { listMembers } from "../members.ts";
import { testDatabase } from "../test/db.ts";
import { testMember, testWorkspace } from "../test/workspace.ts";
import { DEMO_DOCUMENTS, readDemoDocument, seedDemo } from "./demo.ts";

const db = await testDatabase();

describe("the demo documents", () => {
  it.each(DEMO_DOCUMENTS.map((d) => d.file))("%s passes the checks run when a spec is saved", (file) => {
    expect(lintSpec(readDemoDocument(file).markdown)).toEqual([]);
  });

  // Mermaid reads `;` as the end of a statement, so one inside a message or note breaks the diagram.
  it.each(DEMO_DOCUMENTS.map((d) => d.file))("%s has no semicolons inside diagrams", (file) => {
    const diagrams = [...readDemoDocument(file).markdown.matchAll(/^```mermaid\n([\s\S]*?)^```$/gm)].map((m) => m[1]!);
    expect(diagrams.filter((d) => d.includes(";"))).toEqual([]);
  });
});

describe("seedDemo", () => {
  let ws: { id: string };
  let admin: Actor;

  beforeAll(async () => {
    ws = await db.run(testWorkspace("showcase"));
    admin = await db.run(testMember(ws.id, { email: "owner@example.com", name: "Owner", role: "admin" }));
  });

  it("fails clearly without an admin", async () => {
    const empty = await db.run(testWorkspace("no-admin"));
    await db.run(testMember(empty.id, { email: "member@example.com", name: "Member" }));
    expect(await db.run(seedDemo(empty.id))).toEqual({ kind: "no-admin" });
  });

  it("creates the tree in every status, with fictional teammates when the admin is alone", async () => {
    const result = await db.run(seedDemo(ws.id));
    expect(result).toMatchObject({ kind: "seeded", invited: ["Ines Okafor", "Tomás Reyes"], skipped: [] });
    expect(result.kind === "seeded" && result.created).toHaveLength(DEMO_DOCUMENTS.length);

    const docs = await db.run(listDocuments(admin));
    expect(docs).toHaveLength(9);
    expect(new Set(docs.map((d) => d.status))).toEqual(new Set(["draft", "in_progress", "in_review", "approved", "rejected"]));
    expect(docs.filter((d) => d.type === "research").map((d) => d.slug).sort()).toEqual(["competitor-approval-flows", "finance-team-interviews"]);

    const tree = await db.run(getTree(admin));
    const at = (slug: string) => tree.find((n) => n.slug === slug)!;
    const childrenOf = (slug: string) => tree.filter((n) => n.parentId === at(slug).id).map((n) => n.slug).sort();
    expect(tree.filter((n) => n.depth === 0).map((n) => n.slug)).toEqual(["payments"]);
    expect(childrenOf("payments")).toEqual(["finance-team-interviews", "payee-verification", "payment-approvals", "same-day-ach-by-default", "scheduled-bill-payments"]);
    expect(childrenOf("payment-approvals")).toEqual(["approval-thresholds", "approver-delegation", "competitor-approval-flows"]);
    expect(at("approval-thresholds").depth).toBe(2);

    // Review requests wait for the admin; the reviewer's threads stay open on the spec they sent back.
    expect(docs.filter((d) => d.waitingForMe).map((d) => d.slug).sort()).toEqual(["approval-thresholds", "finance-team-interviews"]);
    expect(docs.find((d) => d.slug === "scheduled-bill-payments")!.openThreads).toBe(4);
  });

  it("adds nothing the second time", async () => {
    const before = await db.run(listMembers(admin));
    const result = await db.run(seedDemo(ws.id));
    expect(result).toMatchObject({ kind: "seeded", invited: [], created: [] });
    expect(result.kind === "seeded" && result.skipped).toHaveLength(DEMO_DOCUMENTS.length);
    expect(await db.run(listDocuments(admin))).toHaveLength(9);
    expect(await db.run(listMembers(admin))).toHaveLength(before.length);
  });
});
