import { describe, expect, it } from "vitest";
import { midOf, roundPath } from "./geometry";

describe("diagram geometry", () => {
  it("rounds the corners of a routed edge", () => {
    expect(roundPath([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }])).toBe("M0,0 L90,0 Q100,0 100,10 L100,50");
  });
  it("puts a label in the middle of the longest segment", () => {
    expect(midOf([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 100 }])).toEqual({ x: 10, y: 50 });
  });
});
