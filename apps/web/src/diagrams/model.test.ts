import { describe, expect, it } from "vitest";
import { splitLabel, toModel } from "./model";

describe("splitLabel", () => {
  it("reads a numbered step", () => {
    expect(splitLabel("1. Initiate: exact payment-type permission on the funding account")).toEqual({
      step: "1",
      title: "Initiate",
      detail: "exact payment-type permission on the funding account",
    });
  });
  it("splits at a line break or a middle dot", () => {
    expect(splitLabel("Inbox<br/>store, drop duplicates")).toEqual({ step: null, title: "Inbox", detail: "store, drop duplicates" });
    expect(splitLabel("HTTP handlers · effect/*-handlers.ts")).toEqual({ step: null, title: "HTTP handlers", detail: "effect/*-handlers.ts" });
  });
  it("keeps a plain label as the title", () => {
    expect(splitLabel("Web app")).toEqual({ step: null, title: "Web app", detail: null });
  });
});

describe("toModel", () => {
  const model = toModel({
    direction: "LR",
    vertices: [
      { id: "web", text: "Pages", classes: ["changed"] },
      { id: "ba", text: "BusinessAccess check", classes: ["new"] },
      { id: "db", text: "Role tables", classes: [], type: "cylinder" },
    ],
    edges: [
      { start: "web", end: "ba", text: "require" },
      { start: "ba", end: "db", text: "", stroke: "dotted" },
    ],
    subGraphs: [
      { id: "team", title: "modules/customer_team", nodes: ["ba"] },
      { id: "api", title: "API", nodes: ["team", "ba"] },
    ],
  });

  it("reads direction, status and shape", () => {
    expect(model.direction).toBe("RIGHT");
    expect(model.nodes.map((n) => [n.id, n.status, n.shape])).toEqual([
      ["web", "changed", "card"],
      ["ba", "new", "card"],
      ["db", null, "database"],
    ]);
  });
  it("puts each box in its innermost group", () => {
    expect(model.nodes.find((n) => n.id === "ba")?.parent).toBe("team");
    expect(model.groups.find((g) => g.id === "team")?.parent).toBe("api");
  });
  it("keeps arrow labels and dotted arrows", () => {
    expect(model.edges.map((e) => [e.label, e.dashed])).toEqual([["require", false], [null, true]]);
  });
});
