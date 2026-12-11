import { describe, expect, it } from "vitest";
import { SPEC_ELEMENTS } from "./elements.ts";
import { AGENT_GUIDE, AGENT_INSTRUCTIONS, EXAMPLE_SPEC } from "./guide.ts";
import { lintDiagrams, lintSpec } from "./lint.ts";

describe("the agent guide", () => {
  it("describes every element the showcase draws, with its Markdown", () => {
    for (const element of SPEC_ELEMENTS) {
      expect(AGENT_GUIDE).toContain(`### ${element.name}`);
      expect(AGENT_GUIDE).toContain(element.markdown);
    }
  });

  it("teaches writing a spec tab by tab", () => {
    for (const tool of ["start_writing", "set_outline", "write_section", "finish_writing", "report_progress"]) expect(AGENT_GUIDE).toContain(tool);
    expect(AGENT_INSTRUCTIONS).toContain("start_writing");
  });

  it("teaches an example that passes every check", () => {
    expect(lintSpec(EXAMPLE_SPEC)).toEqual([]);
  });

  it("only shows diagrams with names that fit their template", () => {
    for (const element of SPEC_ELEMENTS) expect(lintDiagrams(element.markdown)).toEqual([]);
  });
});
