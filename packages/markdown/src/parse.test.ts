import { describe, expect, it } from "vitest";
import { parseSpecFile, reviewedSource, SpecFileError } from "./parse";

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
      ["implementation", "data", 1],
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

  it.each(["<!-- instructions -->", "<!-- agent-handoff -->"])("hides historical %s but rejects new submissions", (marker) => {
    const source = file + "\n" + marker + "\n\n# Build\nAgent only.";
    expect(() => parseSpecFile(source)).toThrow(SpecFileError);
    expect(reviewedSource(source)).toEqual(file);
    const example = file + "\n~~~\n" + marker + "\n~~~";
    expect(reviewedSource(example)).toEqual(example);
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

  it("rejects two sections with the same name in one part", () => {
    expect(() => parseSpecFile("# Data\na\n\n# Data\nb")).toThrow(/Data/);
  });

  it("rejects a file with no sections", () => {
    expect(() => parseSpecFile("---\ntitle: x\n---\n")).toThrow(SpecFileError);
  });
});