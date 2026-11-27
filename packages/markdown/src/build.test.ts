import { describe, expect, it } from "vitest";
import { buildSpecFile } from "./build";
import { parseSpecFile } from "./parse";

const samples = {
  "all parts": `---
title: Transfer approvals
type: spec
links:
  depends_on: [roles-and-permissions]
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
`,
  "readable only": "# Overview\nText",
  "code block with a hash": "# API\n```\n# not a heading\n```",
};

describe("buildSpecFile", () => {
  for (const [name, source] of Object.entries(samples)) {
    it(`gives back the same parts and sections (${name})`, () => {
      const parsed = parseSpecFile(source);
      expect(parseSpecFile(buildSpecFile(parsed))).toEqual(parsed);
    });
  }

  it("leaves out the frontmatter block when there is none", () => {
    expect(buildSpecFile(parseSpecFile("# Overview\nText"))).toBe("# Overview\n\nText\n");
  });

  it("writes each marker only when that part has sections", () => {
    const plain = buildSpecFile(parseSpecFile("# Overview\nText"));
    expect(plain).not.toContain("instructions -->");
    expect(plain).not.toContain("implementation -->");
    const full = buildSpecFile(parseSpecFile(samples["all parts"]));
    expect(full).toContain("\n<!-- implementation -->\n");
    expect(full).toContain("\n<!-- instructions -->\n");
  });

  it("orders sections by part, then position, whatever order they are given in", () => {
    const { frontmatter, sections } = parseSpecFile(samples["all parts"]);
    const shuffled = [...sections].reverse();
    expect(buildSpecFile({ frontmatter, sections: shuffled })).toBe(buildSpecFile({ frontmatter, sections }));
  });
});
