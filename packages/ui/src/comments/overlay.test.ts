import { describe, expect, it } from "vitest";
import { hitTest, place } from "./overlay";

const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });

describe("hitTest", () => {
  const targets = [
    { id: "long", rects: [box(100, 10, 500, 30), box(0, 40, 300, 60)] },
    { id: "short", rects: [box(200, 10, 260, 30)] },
  ];
  it("finds the passage whose line boxes contain the point, on any line", () => {
    expect(hitTest(targets, 120, 20)).toBe("long");
    expect(hitTest(targets, 10, 50)).toBe("long");
  });
  it("prefers the smaller passage where they overlap", () => {
    expect(hitTest(targets, 230, 20)).toBe("short");
  });
  it("misses the gaps between lines and everything outside", () => {
    expect(hitTest(targets, 120, 35)).toBeUndefined();
    expect(hitTest(targets, 400, 50)).toBeUndefined();
    expect(hitTest([], 0, 0)).toBeUndefined();
  });
});

describe("place", () => {
  const viewport = { width: 1000, height: 800 };
  const card = { width: 360, height: 200 };
  it("puts the card below the passage, lined up with it", () => {
    expect(place(box(100, 100, 400, 120), card, viewport)).toEqual({ left: 100, top: 128, height: 200, side: "below" });
  });
  it("puts it above when it does not fit below", () => {
    expect(place(box(100, 700, 400, 720), card, viewport)).toEqual({ left: 100, top: 492, height: 200, side: "above" });
  });
  it("takes the roomier side, cut to the room there, when it fits neither", () => {
    expect(place(box(100, 150, 400, 600), card, viewport)).toEqual({ left: 100, top: 608, height: 184, side: "below" });
    expect(place(box(100, 200, 400, 700), card, viewport)).toEqual({ left: 100, top: 8, height: 184, side: "above" });
  });
  it("never cuts the card to less than a few lines", () => {
    expect(place(box(100, 100, 400, 790), card, viewport)).toEqual({ left: 100, top: -68, height: 160, side: "above" });
  });
  it("stays on the side it was given, cut to the room there, when the card grows", () => {
    // Placed below with room to spare, then grown past the room below: still below, scrolling.
    expect(place(box(100, 500, 400, 520), { width: 360, height: 400 }, viewport, "below")).toEqual({ left: 100, top: 528, height: 264, side: "below" });
    // Placed above, grown: still above, its bottom edge stays by the passage.
    expect(place(box(100, 700, 400, 720), { width: 360, height: 300 }, viewport, "above")).toEqual({ left: 100, top: 392, height: 300, side: "above" });
  });
  it("keeps the card inside the viewport sideways", () => {
    expect(place(box(900, 100, 980, 120), card, viewport).left).toBe(632);
    expect(place(box(-40, 100, 80, 120), card, viewport).left).toBe(8);
    expect(place(box(10, 100, 80, 120), { width: 374, height: 100 }, { width: 390, height: 800 }).left).toBe(8);
  });
});
