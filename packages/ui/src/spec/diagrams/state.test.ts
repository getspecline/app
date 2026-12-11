import { describe, expect, it } from "vitest";
import { toStates } from "./state";

describe("toStates", () => {
  // What Mermaid's state parser gives for start, end, a labelled state, a detail line, a mark, a composite state and a note.
  const model = toStates({
    nodes: [
      { id: "root_start", shape: "stateStart", label: "root_start", cssClasses: " statediagram-state" },
      { id: "Outlining", shape: "rect", label: "Outlining", cssClasses: "new statediagram-state" },
      { id: "Revising", shape: "rect", label: "Being revised", cssClasses: "changed statediagram-state" },
      { id: "Done", shape: "roundedWithTitle", label: "Done", isGroup: true, cssClasses: " statediagram-state statediagram-cluster" },
      { id: "Archived", shape: "rectWithTitle", label: "Archived", description: ["kept for a year"], parentId: "Done", cssClasses: " statediagram-state" },
      { id: "Archived----parent", shape: "noteGroup", label: "only admins", isGroup: true },
      { id: "Archived----note-3", shape: "note", label: "only admins", parentId: "Archived----parent" },
      { id: "check", shape: "choice", label: "check", cssClasses: "new statediagram-state" },
      { id: "root_end", shape: "stateEnd", label: "root_end" },
    ],
    edges: [
      { id: "edge0", start: "root_start", end: "Outlining", label: "start writing", classes: "transition" },
      { id: "edge1", start: "Outlining", end: "Revising", label: "", classes: "transition" },
      { id: "Archived-Archived----note-3", start: "Archived", end: "Archived----note-3", classes: "transition note-edge" },
      { id: "edge2", start: "Archived", end: "gone", label: "x", classes: "transition" },
    ],
  });

  it("reads each state's kind, title, detail and mark", () => {
    expect(model.nodes.map((n) => [n.id, n.kind, n.title, n.detail, n.status])).toEqual([
      ["root_start", "start", "", null, null],
      ["Outlining", "state", "Outlining", null, "new"],
      ["Revising", "state", "Being revised", null, "changed"],
      ["Archived", "state", "Archived", "kept for a year", null],
      ["Archived----note-3", "note", "only admins", null, null],
      ["check", "choice", "", null, null],
      ["root_end", "end", "", null, null],
    ]);
  });

  it("draws composite states as groups and puts a note beside its state", () => {
    expect(model.groups).toEqual([{ id: "Done", title: "Done", parent: null }]);
    expect(model.nodes.find((n) => n.id === "Archived")?.parent).toBe("Done");
    expect(model.nodes.find((n) => n.kind === "note")?.parent).toBe("Done");
  });

  it("keeps transition labels, marks note lines and drops transitions to unknown states", () => {
    expect(model.edges.map((e) => [e.source, e.target, e.label, e.note])).toEqual([
      ["root_start", "Outlining", "start writing", false],
      ["Outlining", "Revising", null, false],
      ["Archived", "Archived----note-3", null, true],
    ]);
  });
});
