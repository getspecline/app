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
