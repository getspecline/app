import { describe, expect, it } from "vitest";
import { toSequence } from "./sequence";

describe("toSequence", () => {
  const model = toSequence({
    actors: new Map([
      ["U", { name: "U", description: "Person", type: "actor" }],
      ["BA", { name: "BA", description: "BusinessAccess", type: "participant" }],
      ["AP", { name: "AP", description: "Approvals feature", type: "participant" }],
    ]),
    order: ["U", "BA", "AP"],
    boxes: [
      { name: "New in this feature", actorKeys: ["BA"] },
      { name: "Separate: approvals feature", actorKeys: ["AP"] },
    ],
    messages: [
      { type: 26, message: { visible: true } },
      { from: "U", to: "BA", message: "Pays a bill", type: 0 },
      { type: 12, message: "allowed" },
      { from: "BA", to: "AP", message: "Hand over", type: 1 },
      { type: 13, message: "denied" },
      { from: "BA", to: "BA", message: "Refuse", type: 0 },
      { type: 14, message: "" },
      { from: "BA", to: "AP", message: "Proposed, depends on Q3", type: 2, placement: 2 },
    ],
  });

  it("reads participants, people and ownership boxes", () => {
    expect(model.actors.map((a) => [a.name, a.person, a.status])).toEqual([
      ["Person", true, null],
      ["BusinessAccess", false, "new"],
      ["Approvals feature", false, "separate"],
    ]);
  });

  it("numbers messages when autonumber is on and keeps frames and notes in order", () => {
    expect(model.items.map((i) => (i.kind === "message" ? `${i.number}:${i.text}${i.dashed ? " (reply)" : ""}` : i.kind))).toEqual([
      "1:Pays a bill",
      "frame",
      "2:Hand over (reply)",
      "else",
      "3:Refuse",
      "end",
      "note",
    ]);
  });
});
