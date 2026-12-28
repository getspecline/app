import * as Schema from "effect/Schema";
import { describe, expect, it } from "vitest";
import { Frontmatter } from "./model.ts";

const decode = Schema.decodeUnknownSync(Frontmatter);

describe("Frontmatter", () => {
  it("accepts a title alone", () => {
    expect(decode({ title: "Transfer approvals" })).toEqual({ title: "Transfer approvals" });
  });

  it("names the missing title", () => {
    expect(() => decode({ type: "spec" })).toThrow(/title/);
  });

  it("rejects an unknown document type", () => {
    expect(() => decode({ title: "x", type: "essay" })).toThrow(/type/);
  });
});

describe("EXAMPLE_SPEC", () => {
  it("teaches one page with topic headings", async () => {
    const { parseSpecFile } = await import("@specline/markdown");
    const { EXAMPLE_SPEC } = await import("./guide.ts");
    const file = parseSpecFile(EXAMPLE_SPEC);
    expect(decode(file.frontmatter).title).toBe("Account nicknames");
    expect(file.sections).toHaveLength(1);
    expect(file.sections[0]).toMatchObject({ part: "design", key: "summary" });
    expect(file.sections[0]?.markdown).toContain("## Name an account");
  });
});
