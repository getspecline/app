import { describe, expect, it } from "vitest";
import { openQuestions } from "./open-questions";

const table = "| # | Question | Decision | Status |\n| --- | --- | --- | --- |\n| Q1 | Limit renames? | Proposed: 10 | Open |\n| D1 | Who renames? | Admins | Decided |";

describe("openQuestions", () => {
  it("lists the Open rows with the tab that holds them", () => {
    expect(openQuestions([{ part: "design", key: "decisions", markdown: table }])).toEqual([{ section: "decisions", number: "Q1", question: "Limit renames?" }]);
  });

  it("ignores the instructions and tables inside code blocks", () => {
    expect(openQuestions([{ part: "instructions", key: "instructions", markdown: table }])).toEqual([]);
    expect(openQuestions([{ part: "design", key: "summary", markdown: "```md\n" + table + "\n```" }])).toEqual([]);
  });
});
