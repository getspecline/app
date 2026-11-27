import { describe, expect, it } from "vitest";
import { parseSpecFile, SpecFileError } from "./parse";

const file = `---
title: Transfer approvals
type: spec
---

# Overview
A company sets a limit.

## Goals
- One

# Behaviour
Held until approved.

<!-- implementation -->

# Architecture
One new check.

<!-- instructions -->

# Data
One new record.
`;

describe("parseSpecFile", () => {
  it("reads frontmatter", () => {
    expect(parseSpecFile(file).frontmatter).toEqual({ title: "Transfer approvals", type: "spec" });
  });

  it("splits top-level headings into sections, in order", () => {
    expect(parseSpecFile(file).sections.map((s) => [s.part, s.key, s.position])).toEqual([
      ["design", "overview", 0],
      ["design", "behaviour", 1],
      ["implementation", "architecture", 0],
      ["instructions", "instructions", 0],
    ]);
  });

  it("keeps lower headings inside their section and leaves the title out", () => {
    const overview = parseSpecFile(file).sections[0]!;
    expect(overview.title).toBe("Overview");
    expect(overview.markdown).toBe("A company sets a limit.\n\n## Goals\n- One");
  });

  it("puts everything in the design part when there are no markers", () => {
    const { sections } = parseSpecFile("# Overview\nText");
    expect(sections.every((s) => s.part === "design")).toBe(true);
  });

  it("allows instructions without an implementation part", () => {
    const { sections } = parseSpecFile("# Overview\na\n\n<!-- instructions -->\n\n# Data\nb");
    expect(sections.map((s) => s.part)).toEqual(["design", "instructions"]);
  });

  it("still reads the older agent-handoff marker as the instructions part", () => {
    const { sections } = parseSpecFile("# Overview\na\n\n<!-- agent-handoff -->\n\n# Rules\nb");
    expect(sections.map((s) => s.part)).toEqual(["design", "instructions"]);
  });

  it("refuses parts out of order", () => {
    expect(() => parseSpecFile("# Overview\na\n\n<!-- instructions -->\n\n# Data\nb\n\n<!-- implementation -->\n\n# Flows\nc")).toThrow(/order/);
  });

  it("allows the same section name in different parts", () => {
    const { sections } = parseSpecFile("# Data\na\n\n<!-- implementation -->\n\n# Data\nb");
    expect(sections.map((s) => `${s.part}:${s.key}`)).toEqual(["design:data", "implementation:data"]);
  });

  it("does not treat a heading inside a code block as a section", () => {
    const { sections } = parseSpecFile("# API\n```\n# not a heading\n```");
    expect(sections).toHaveLength(1);
  });

  it("rejects text before the first section", () => {
    expect(() => parseSpecFile("Loose text\n\n# Overview")).toThrow(SpecFileError);
  });

  it("keeps the instructions as one Markdown document, headings and loose text included", () => {
    const { sections } = parseSpecFile("# Overview\na\n\n<!-- instructions -->\n\nRead this first.\n\n# Data\nb\n\n## Rules\nc");
    const instructions = sections.filter((s) => s.part === "instructions");
    expect(instructions).toHaveLength(1);
    expect(instructions[0]).toMatchObject({ key: "instructions", title: "Instructions", markdown: "Read this first.\n\n# Data\nb\n\n## Rules\nc" });
  });

  it("has no instructions section when the marker is followed by nothing", () => {
    expect(parseSpecFile("# Overview\na\n\n<!-- instructions -->\n").sections.map((s) => s.part)).toEqual(["design"]);
  });

  it("rejects two sections with the same name in one part", () => {
    expect(() => parseSpecFile("# Data\na\n\n# Data\nb")).toThrow(/Data/);
  });

  it("rejects a file with no sections", () => {
    expect(() => parseSpecFile("---\ntitle: x\n---\n")).toThrow(SpecFileError);
  });
});