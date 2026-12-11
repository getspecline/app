import { describe, expect, it } from "vitest";
import { diffBlocks, diffWords, summarise } from "./diff";

const before = `# Approvals

A company sets a limit on transfers. Transfers above it wait for a second person.

| Who | Can |
| --- | --- |
| Admin | Approve |

Held transfers are released together.
`;

const after = `# Approvals

A company sets a limit on payments. Payments above it wait for a second person.

- Admins approve
- Owners approve

Held transfers are released together.
`;

const statuses = (blocks: ReturnType<typeof diffBlocks>) => blocks.map((b) => [b.status, b.markdown.split("\n")[0]]);

describe("diffBlocks", () => {
  it("marks every block added when there is no old version", () => {
    const blocks = diffBlocks(null, after);
    expect(blocks.map((b) => b.status)).toEqual(["added", "added", "added", "added"]);
    expect(blocks[2]!.markdown).toBe("- Admins approve\n- Owners approve");
  });

  it("finds reworded, new and deleted blocks, a removed one where it used to be", () => {
    const blocks = diffBlocks(before, after);
    expect(statuses(blocks)).toEqual([
      ["same", "# Approvals"],
      ["changed", "A company sets a limit on payments. Payments above it wait for a second person."],
      ["removed", "| Who | Can |"],
      ["added", "- Admins approve"],
      ["same", "Held transfers are released together."],
    ]);
    expect(blocks[1]!.before).toBe("A company sets a limit on transfers. Transfers above it wait for a second person.");
    expect(blocks[2]!.markdown).toBe("| Who | Can |\n| --- | --- |\n| Admin | Approve |");
    expect(summarise(blocks)).toEqual({ added: 1, changed: 1, removed: 1 });
  });

  it("treats a paragraph replaced by unrelated text as removed and added", () => {
    const blocks = diffBlocks("# A\n\nTransfers wait for approval.\n", "# A\n\nThe dashboard shows every team.\n");
    expect(statuses(blocks)).toEqual([
      ["same", "# A"],
      ["removed", "Transfers wait for approval."],
      ["added", "The dashboard shows every team."],
    ]);
    expect(blocks.every((b) => b.before === undefined)).toBe(true);
  });

  it("marks an edited mermaid diagram changed", () => {
    const diagram = (to: string) => `Flow:\n\n\`\`\`mermaid\nflowchart LR\n  Requested --> Approved\n  Approved --> ${to}\n\`\`\`\n`;
    const blocks = diffBlocks(diagram("Released"), diagram("Paid"));
    expect(blocks.map((b) => b.status)).toEqual(["same", "changed"]);
    expect(blocks[1]!.before).toContain("Approved --> Released");
    expect(blocks[1]!.markdown).toContain("Approved --> Paid");
  });

  it("does not pair blocks of different kinds", () => {
    const blocks = diffBlocks("```js\nconst a = 1;\n```\n", "```ts\nconst a = 1;\n```\n");
    expect(blocks.map((b) => b.status)).toEqual(["removed", "added"]);
  });

  it("gives all same for identical input, whatever the whitespace", () => {
    const blocks = diffBlocks(before, before.replace("Held transfers", "Held   transfers"));
    expect(blocks.every((b) => b.status === "same")).toBe(true);
    expect(summarise(blocks)).toEqual({ added: 0, changed: 0, removed: 0 });
  });
});

describe("diffWords", () => {
  const pairs: Array<[string, string]> = [
    ["A company sets a limit on transfers.", "A company sets a limit on payments."],
    ["one two three", "zero one three four"],
    ["  leading and trailing  ", "leading\nand  trailing"],
    ["", "new text"],
    ["old text", ""],
  ];

  for (const [from, to] of pairs) {
    it(`rebuilds both sides (${JSON.stringify(from)} → ${JSON.stringify(to)})`, () => {
      const ops = diffWords(from, to);
      expect(ops.filter((o) => o.op !== "del").map((o) => o.text).join("")).toBe(to);
      expect(ops.filter((o) => o.op !== "ins").map((o) => o.text).join("")).toBe(from);
      for (let k = 1; k < ops.length; k++) expect(ops[k]!.op).not.toBe(ops[k - 1]!.op);
    });
  }

  it("marks only the words that changed", () => {
    expect(diffWords("wait for a second person", "wait for one other person")).toEqual([
      { op: "same", text: "wait for " },
      { op: "del", text: "a second" },
      { op: "ins", text: "one other" },
      { op: "same", text: " person" },
    ]);
  });
});
