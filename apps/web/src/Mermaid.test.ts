import { describe, expect, it } from "vitest";
import { prepare } from "./Mermaid";

describe("prepare", () => {
  it("adds the ownership classes to flowcharts and data models, also after a config block", () => {
    expect(prepare("flowchart LR\n  a:::new", "light")).toContain("classDef new");
    expect(prepare("---\nconfig:\n  layout: elk\n---\nerDiagram\n  a { id id }", "dark")).toContain("classDef changed");
  });

  it("colours sequence boxes by their first word and leaves other boxes alone", () => {
    const out = prepare("sequenceDiagram\n  box New: BusinessAccess\n  participant B\n  end\n  box Lobby\n  end", "light");
    expect(out).toContain("box rgba(31,122,69,0.07) New: BusinessAccess");
    expect(out).toContain("box Lobby");
  });

  it("finds the diagram type after a config block and %% comment lines", () => {
    expect(prepare("---\nconfig:\n  layout: elk\n---\n%% template: system\nflowchart LR\n  a", "light")).toContain("classDef new");
  });

  it("leaves other diagram types unchanged", () => {
    expect(prepare("stateDiagram-v2\n  [*] --> a", "light")).toBe("stateDiagram-v2\n  [*] --> a");
  });
});
