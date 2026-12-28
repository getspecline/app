import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import type { KnowledgeWrite } from "@specline/contract";
import { getKnowledge, moveKnowledge, verifyKnowledge, writeKnowledge } from "./knowledge.ts";
import { contentHash } from "./snapshots.ts";
import { testDatabase } from "./test/db.ts";
import { testMember, testWorkspace } from "./test/workspace.ts";

const db = await testDatabase();
async function member(name: string) {
  const ws = await db.run(testWorkspace(name));
  return db.run(testMember(ws.id, { name, email: name + "@example.com" }));
}
const page = (slug: string): KnowledgeWrite => ({
  slug, title: slug, expectedRevision: 0, kind: "feature",
  blocks: [{
    title: "Access", type: "rule", content: "An active role is required.", evidence: "direct",
    sources: [{ repository: "app", path: "roles.ts", commit: "abc1234" }],
  }],
});
const relationship = (targetEntryId: string, blockId: string) => ({
  type: "requires" as const, targetEntryId, blockId, reason: "Role data must exist to load the invitation.",
});

it("persists directed relationships in snapshots independently of placement, navigation and verification", async () => {
  const actor = await member("graph");
  const save = (input: KnowledgeWrite) => db.run(writeKnowledge(actor, input));
  const role = await save(page("role"));
  const invite = await save({ ...page("invite"), relatedSlugs: ["role"] });
  const link = relationship(role.entryId, invite.content.blocks[0]!.id);
  const input = { ...page("invite"), blocks: invite.content.blocks, expectedRevision: 1 };
  const read = () => db.run(getKnowledge(actor, "invite"));
  expect((await read()).revisions[0]!.content.relationships).toBeUndefined();
  await db.run(verifyKnowledge(actor, "invite", 1, link.blockId));
  const v2 = await save({ ...input, relationships: [link] });
  expect(v2.revision).toBe(2);
  expect(v2.content.relationships).toEqual([{ ...link, blockHash: contentHash(invite.content.blocks[0]) }]);
  expect((await read()).verified).toHaveLength(1);
  expect((await read()).entryId).toBe(invite.entryId);
  expect((await save({ ...input, expectedRevision: 2 })).revision).toBe(2);
  await db.run(moveKnowledge(actor, "role", "invite", null));
  const reverse = relationship(invite.entryId, role.content.blocks[0]!.id);
  await save({ ...page("role"), blocks: role.content.blocks, expectedRevision: 1, relationships: [reverse] });
  const changed = [{ ...invite.content.blocks[0]!, content: "An active custom role is required." }];
  const v3 = await save({ ...input, expectedRevision: 2, blocks: changed });
  expect(v3.content.relationships).toEqual(v2.content.relationships);
  expect(v3.content.relationships![0]!.blockHash).not.toBe(contentHash(changed[0]));
  const v4 = await save({ ...input, expectedRevision: 3, blocks: changed, relationships: [link] });
  expect(v4.content.relationships![0]!.blockHash).toBe(contentHash(changed[0]));
  await expect(save({ ...page("invite"), expectedRevision: 4 })).rejects.toMatchObject({ _tag: "InvalidInput" });
  const v5 = await save({ ...page("invite"), expectedRevision: 4, relationships: [] });
  expect(v5.content.relationships).toBeUndefined();
  expect((await read()).revisions.map(r => r.content.relationships)).toEqual([
    undefined, v4.content.relationships, v2.content.relationships, v2.content.relationships, undefined,
  ]);
});

it("rejects foreign, missing, self and duplicate edges without touching either workspace", async () => {
  const owner = await member("owner");
  const other = await member("other");
  const foreign = await db.run(writeKnowledge(other, page("role")));
  const role = await db.run(writeKnowledge(owner, page("role")));
  const invite = await db.run(writeKnowledge(owner, page("invite")));
  const link = relationship(role.entryId, invite.content.blocks[0]!.id);
  for (const relationships of [
    [{ ...link, targetEntryId: foreign.entryId }], [{ ...link, targetEntryId: randomUUID() }],
    [{ ...link, targetEntryId: invite.entryId }], [{ ...link, blockId: role.content.blocks[0]!.id }],
    [link, { ...link, reason: "Different wording" }], [{ ...link, reason: " " }],
  ]) {
    await expect(db.run(writeKnowledge(owner, { ...page("invite"), blocks: invite.content.blocks,
      expectedRevision: 1, relationships }))).rejects.toMatchObject({ _tag: "InvalidInput" });
  }
  expect((await db.run(getKnowledge(owner, "invite"))).latest).toBe(1);
  expect((await db.run(getKnowledge(other, "role"))).latest).toBe(1);
});

it("allows only internal Discovery writes to preserve server-assigned IDs for new blocks", async () => {
  const actor = await member("apply");
  const input = { ...page("invite"), blocks: [{ ...page("invite").blocks[0]!, id: randomUUID() }] };
  await expect(db.run(writeKnowledge(actor, input))).rejects.toMatchObject({ _tag: "InvalidInput" });
  const saved = await db.run(writeKnowledge(actor, input, { discovery: true }));
  expect(saved.content.blocks).toEqual(input.blocks);
});

it("keeps the graph through lifecycle transitions and avoids revisions on order-only changes", async () => {
  const actor = await member("lifecycle");
  const target = await db.run(writeKnowledge(actor, page("roles")));
  const second = await db.run(writeKnowledge(actor, page("assignments")));
  const draft = await db.run(writeKnowledge(actor, page("invites")));
  const block = draft.content.blocks[0]!;
  const update = { ...page("invites"), blocks: [block], expectedRevision: 1 };
  const links = [relationship(target.entryId, block.id),
    { ...relationship(second.entryId, block.id), type: "triggers" as const, reason: "Acceptance assigns the selected roles." }];
  await expect(db.run(writeKnowledge(actor, { ...update, relationships: links,
    blocks: [{ ...block, evidence: "unknown", sources: [] }] }))).rejects.toMatchObject({ _tag: "InvalidInput" });
  const result = await db.run(writeKnowledge(actor, { ...update, relationships: links }, { discovery: true, lifecycle: "removed" }));
  expect(result.content.lifecycle).toBe("removed");
  const repeat = await db.run(writeKnowledge(actor, { ...update, relationships: links.reverse(), expectedRevision: 2 }));
  expect(repeat.revision).toBe(2);
  expect(repeat.content.lifecycle).toBe("removed");
  const restored = await db.run(writeKnowledge(actor, { ...update, expectedRevision: 2 }, { discovery: true, lifecycle: "active" }));
  expect(restored.entryId).toBe(draft.entryId);
  expect(restored.content.lifecycle).toBeUndefined();
  expect(restored.content.relationships).toEqual(result.content.relationships);
  expect(restored.revision).toBe(3);
});
