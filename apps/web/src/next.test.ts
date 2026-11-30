import { describe, expect, it } from "vitest";
import { safeNext } from "./next";

const origin = "https://specline.example";

describe("safeNext", () => {
  it("keeps a path on this site, with its query and fragment", () => {
    expect(safeNext("/main", origin)).toBe("/main");
    expect(safeNext("/main/specs/x?part=a#h", origin)).toBe("/main/specs/x?part=a#h");
  });

  it("refuses anything a browser could read as another site, or not a path", () => {
    for (const next of ["//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "https://evil.example", "javascript:alert(1)", "", undefined]) {
      expect(safeNext(next, origin)).toBeNull();
    }
  });
});
