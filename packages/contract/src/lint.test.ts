import { describe, expect, it } from "vitest";
import { lintDiagram, lintDiagrams, templateFor } from "./lint.ts";

describe("templateFor", () => {
  it("uses the declared template, or picks one from the diagram", () => {
    expect(templateFor("%% template: system\nflowchart LR\n a --> b")).toBe("system");
    expect(templateFor("flowchart LR\n a --> b")).toBe("steps");
    expect(templateFor("flowchart LR\n subgraph api\n a\n end")).toBe("system");
    expect(templateFor("---\nconfig:\n  layout: elk\n---\nsequenceDiagram\n A->>B: hi")).toBe("sequence");
  });
});

describe("lintDiagram", () => {
  it("accepts short, well-named steps", () => {
    expect(lintDiagram('flowchart LR\n A["1. Initiate: exact permission on the funding account"] --> B["2. Approve: scoped permission"]', "x")).toEqual([]);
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

describe("lintDiagrams", () => {
  it("says which section a problem is in", () => {
    const notes = lintDiagrams('# Architecture\n\n```mermaid\nflowchart LR\n subgraph a\n X["A component name far too long for a box"]\n end\n```\n');
    expect(notes[0]).toMatch(/^Diagram in "Architecture"/);
  });
});
