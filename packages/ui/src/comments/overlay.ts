/**
 * Geometry for the comment overlay, as pure functions over rectangles in viewport coordinates.
 * Highlights are drawn with the CSS Custom Highlight API, so there is no element to hover: the pointer
 * is tested against each passage's line boxes instead, and the card is placed next to the passage.
 */

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The passage under a point: the id of the target with a line box containing it. Where passages
 * overlap, the smallest one wins, so a short quote inside a longer one can still be reached.
 */
export function hitTest(targets: ReadonlyArray<{ id: string; rects: ArrayLike<Box> }>, x: number, y: number): string | undefined {
  let best: { id: string; area: number } | undefined;
  for (const { id, rects } of targets) {
    const all = Array.from(rects);
    if (!all.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) continue;
    const area = all.reduce((sum, r) => sum + (r.right - r.left) * (r.bottom - r.top), 0);
    if (!best || area < best.area) best = { id, area };
  }
  return best?.id;
}

const MIN_HEIGHT = 160;

export type Side = "below" | "above";

/**
 * Where a card goes for a passage: below it when it fits, else above it when that fits, else on the
 * roomier side, cut to the room there (`height`; the card scrolls). Lined up with the passage's left
 * edge and kept `margin` inside the viewport. Given a `side`, it stays on that side, so a card that
 * grows while open (a list of people to mention) does not jump over the passage.
 */
export function place(anchor: Box, card: { width: number; height: number }, viewport: { width: number; height: number }, side?: Side, gap = 8, margin = 8): { left: number; top: number; height: number; side: Side } {
  const roomBelow = viewport.height - margin - anchor.bottom - gap;
  const roomAbove = anchor.top - gap - margin;
  const below = side ? side === "below" : card.height <= roomBelow || (card.height > roomAbove && roomBelow >= roomAbove);
  // Never cut to less than a few lines, even with the passage at the viewport's edge.
  const height = Math.min(card.height, Math.max(MIN_HEIGHT, below ? roomBelow : roomAbove));
  const top = below ? anchor.bottom + gap : anchor.top - gap - height;
  const left = Math.max(margin, Math.min(anchor.left, viewport.width - card.width - margin));
  return { left, top, height, side: below ? "below" : "above" };
}
