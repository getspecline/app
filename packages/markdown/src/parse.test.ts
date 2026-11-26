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

<!-- agent-handoff -->

# Data
One new record.
`;

describe("parseSpecFile", () => {
  it("reads frontmatter", () => {
    expect(parseSpecFile(file).frontmatter).toEqual({ title: "Transfer approvals", type: "spec" });
  });

  it("splits top-level headings into sections, in order", () => {
    expect(parseSpecFile(file).sections.map((s) => [s.part, s.key, s.position])).toEqual([
      ["readable", "overview", 0],
      ["readable", "behaviour", 1],
      ["handoff", "data", 0],
    ]);
  });

  it("keeps lower headings inside their section and leaves the title out", () => {
    const overview = parseSpecFile(file).sections[0]!;
    expect(overview.title).toBe("Overview");
    expect(overview.markdown).toBe("A company sets a limit.\n\n## Goals\n- One");
  });

  it("has no handoff sections when the marker is missing", () => {
    const { sections } = parseSpecFile("# Overview\nText");
    expect(sections.every((s) => s.part === "readable")).toBe(true);
  });

  it("does not treat a heading inside a code block as a section", () => {
    const { sections } = parseSpecFile("# API\n```\n# not a heading\n```");
    expect(sections).toHaveLength(1);
  });

  it("rejects text before the first section", () => {
    expect(() => parseSpecFile("Loose text\n\n# Overview")).toThrow(SpecFileError);
  });

  it("rejects text between the marker and the first handoff section", () => {
    expect(() => parseSpecFile("# Overview\na\n\n<!-- agent-handoff -->\n\nLoose\n\n# Data\nb")).toThrow(SpecFileError);
  });

  it("rejects two sections with the same name in one part", () => {
    expect(() => parseSpecFile("# Data\na\n\n# Data\nb")).toThrow(/Data/);
  });

  it("rejects a file with no sections", () => {
    expect(() => parseSpecFile("---\ntitle: x\n---\n")).toThrow(SpecFileError);
  });
});