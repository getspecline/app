export interface Point {
  x: number;
  y: number;
}

/** An orthogonal path through the points, with rounded corners. */
export function roundPath(pts: Point[], r = 10): string {
  let d = `M${pts[0]!.x},${pts[0]!.y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1]!, b = pts[i]!, c = pts[i + 1]!;
    const l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y);
    const d1 = Math.min(r, l1 / 2), d2 = Math.min(r, l2 / 2);
    const u1 = { x: (b.x - a.x) / (l1 || 1), y: (b.y - a.y) / (l1 || 1) };
    const u2 = { x: (c.x - b.x) / (l2 || 1), y: (c.y - b.y) / (l2 || 1) };
    d += ` L${b.x - u1.x * d1},${b.y - u1.y * d1} Q${b.x},${b.y} ${b.x + u2.x * d2},${b.y + u2.y * d2}`;
  }
  const z = pts[pts.length - 1]!;
  return `${d} L${z.x},${z.y}`;
}

/** A small filled arrow head at the last point. */
export function arrowHead(pts: Point[]): string {
  const b = pts[pts.length - 1]!, a = pts[pts.length - 2]!;
  const angle = Math.atan2(b.y - a.y, b.x - a.x), s = 7;
  const p = (t: number) => `${b.x - s * Math.cos(angle - t)},${b.y - s * Math.sin(angle - t)}`;
  return `M${b.x},${b.y} L${p(0.5)} L${p(-0.5)} Z`;
}

/** The middle of the longest segment, where a label reads best. */
export function midOf(pts: Point[]): Point {
  let best = 0;
  let at = { x: pts[0]!.x, y: pts[0]!.y };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!;
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l > best) {
      best = l;
      at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  }
  return at;
}
