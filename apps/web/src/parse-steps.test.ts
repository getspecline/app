import { describe, expect, it } from "vitest";
import { parseSteps } from "./parse-steps";

describe("parseSteps", () => {
  it("splits at second-level headings and drops their numbers", () => {
    expect(parseSteps("## 1. Pick an account\nChoose **Operating**.\n\n## 2) Confirm\nDone.")).toEqual([
      { title: "Pick an account", markdown: "Choose **Operating**." },
      { title: "Confirm", markdown: "Done." },
    ]);
  });

  it("keeps a heading inside a code block as content", () => {
    const steps = parseSteps("## Send\n```md\n## not a step\n```");
    expect(steps).toHaveLength(1);
    expect(steps[0]!.markdown).toContain("## not a step");
  });

  it("ignores text before the first step", () => {
    expect(parseSteps("intro\n## Only step\nx")).toEqual([{ title: "Only step", markdown: "x" }]);
  });
});
