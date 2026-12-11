import { describe, expect, it } from "vitest";
import { lintDiagram, lintDiagrams, lintStructure, templateFor } from "./lint.ts";

describe("templateFor", () => {
  it("uses the declared template, or picks one from the diagram", () => {
    expect(templateFor("%% template: system\nflowchart LR\n a --> b")).toBe("system");
    expect(templateFor("flowchart LR\n a --> b")).toBe("system");
    expect(templateFor("%% labels: always\nflowchart LR\n a --> b")).toBe("system");
    expect(templateFor("flowchart LR\n subgraph api\n a\n end")).toBe("system");
    expect(templateFor("---\nconfig:\n  layout: elk\n---\nsequenceDiagram\n A->>B: hi")).toBe("sequence");
    expect(templateFor("stateDiagram-v2\n [*] --> A")).toBe("state");
  });
});

describe("lintDiagram", () => {
  it("accepts short, well-named steps", () => {
    expect(lintDiagram('%% template: steps\nflowchart LR\n A["1. Initiate: exact permission on the funding account"] --> B["2. Approve: scoped permission"]', "x")).toEqual([]);
  });

  it("names a title that is a sentence", () => {
    const notes = lintDiagram('flowchart LR\n subgraph web\n P["Accounts, payments and bill pay pages"]\n end', "Architecture");
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/Accounts, payments and bill pay pages.*too long/);
  });

  it("flags long arrow labels and sequence messages", () => {
    expect(lintDiagram('flowchart LR\n A -->|"require initiate bill payment on the funding account"| B', "x")[0]).toMatch(/arrow label/);
    expect(lintDiagram("sequenceDiagram\n participant A as Web app\n A->>A: " + "word ".repeat(20), "x")[0]).toMatch(/message/);
  });
});

describe("lintDiagram for states", () => {
  const writing = `stateDiagram-v2
  [*] --> Outlining: start writing
  Outlining --> Filling:::new: first tab sent
  Filling --> Revising: a written tab is sent again
  Revising --> Finished: finish
  state check <<choice>>
  Finished --> check
  note right of Filling : waits for the next tab
  Finished --> [*]`;

  it("accepts short state names and transition labels, and ignores start, end, choices and notes", () => {
    expect(lintDiagram(writing, "x")).toEqual([]);
  });

  it("names a state title, detail or transition label that is too long, and too many states", () => {
    const notes = lintDiagram(`stateDiagram-v2
  state "Waiting for the account owner to approve" as Waiting
  Review : In review · waits for a reviewer to open the spec and read it
  Waiting --> Review: the account owner approves the change request`, "Behaviour");
    expect(notes[0]).toMatch(/"Waiting for the account owner to approve" is too long for a state title/);
    expect(notes[1]).toMatch(/the detail "waits for a reviewer/);
    expect(notes[2]).toMatch(/transition label/);
    const many = Array.from({ length: 13 }, (_, i) => `  S${i} --> S${i + 1}`).join("\n");
    expect(lintDiagram(`stateDiagram-v2\n${many}`, "x").at(-1)).toMatch(/14 states is too many/);
  });
});

describe("lintDiagrams", () => {
  it("says which section a problem is in", () => {
    const notes = lintDiagrams('# Architecture\n\n```mermaid\nflowchart LR\n subgraph a\n X["A component name far too long for a box"]\n end\n```\n');
    expect(notes[0]).toMatch(/^Diagram in "Architecture"/);
  });
});

describe("lintStructure", () => {
  it("accepts the outline, with tabs left out", () => {
    expect(lintStructure("# Summary\nx\n# Decisions\ny\n<!-- implementation -->\n# Architecture\nz\n<!-- instructions -->\n# Anything\n")).toEqual([]);
  });

  it("names a tab the outline does not have and tabs out of order", () => {
    const notes = lintStructure("# Overview\n\n# Decisions\n\n# Summary\n");
    expect(notes[0]).toMatch(/Design has a tab "Overview"/);
    expect(notes[1]).toMatch(/out of order/);
  });

  it("ignores headings in code blocks and lets research choose its tabs", () => {
    expect(lintStructure("# Summary\n```md\n# Not a tab\n```\n")).toEqual([]);
    expect(lintStructure("---\ntitle: x\ntype: research\n---\n# Vendors\n")).toEqual([]);
  });
});
