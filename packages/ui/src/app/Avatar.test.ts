import { describe, expect, it } from "vitest";
import { pixelAvatar } from "./Avatar";

describe("pixelAvatar", () => {
  it("is the same for the same email and differs between people", () => {
    expect(pixelAvatar("demo@specline.local")).toEqual(pixelAvatar("demo@specline.local"));
    expect(pixelAvatar("demo@specline.local")).not.toEqual(pixelAvatar("someone@example.com"));
  });

  it("is mirrored around the middle column", () => {
    const { cells } = pixelAvatar("demo@specline.local");
    const has = (x: number, y: number) => cells.some(([cx, cy]) => cx === x && cy === y);
    for (const [x, y] of cells) expect(has(4 - x, y)).toBe(true);
  });
});
