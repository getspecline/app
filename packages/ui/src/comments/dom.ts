import { type Collapsed, collapse, locate, MAX_QUOTE, positionOf, type Quote, quoteAt } from "./anchor";

/**
 * The browser half of anchoring: reads a rendered section into text the way the server reads its
 * Markdown, and turns selections into quotes and quotes back into DOM ranges. Nothing here changes
 * the DOM, so React keeps owning it; highlights are drawn with the CSS Custom Highlight API.
 */

/** Text a reader sees but the Markdown does not contain, or that cannot be quoted: drawn diagrams, controls, generated labels. */
const SKIP = "svg, [role='img'], button, script, style, [aria-hidden='true'], [data-comment-skip]";

export interface TextIndex {
  nodes: Array<Text | null>;
  collapsed: Collapsed;
}

/** The section's words in reading order: text nodes, with a space wherever one block ends and another starts. */
export function indexText(root: Element): TextIndex {
  const pieces: Array<string | null> = [];
  const nodes: Array<Text | null> = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      pieces.push((node as Text).data);
      nodes.push(node as Text);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    if (el.matches(SKIP)) return;
    if (el.tagName === "BR") {
      pieces.push(null);
      nodes.push(null);
      return;
    }
    const display = getComputedStyle(el).display;
    if (display === "none") return;
    const block = !display.startsWith("inline") && display !== "contents";
    if (block) {
      pieces.push(null);
      nodes.push(null);
    }
    for (const child of el.childNodes) walk(child);
    if (block) {
      pieces.push(null);
      nodes.push(null);
    }
  };
  for (const child of root.childNodes) walk(child);
  return { nodes, collapsed: collapse(pieces) };
}

/** A DOM boundary point as a position in the collapsed text. Points outside indexed text snap to the next indexed text. */
function position(index: TextIndex, container: Node, offset: number): number {
  const direct = container.nodeType === Node.TEXT_NODE ? index.nodes.indexOf(container as Text) : -1;
  if (direct >= 0) return positionOf(index.collapsed, direct, offset);
  const point = document.createRange();
  point.setStart(container, offset);
  const next = index.nodes.findIndex((n) => n !== null && point.comparePoint(n, 0) >= 0);
  return next < 0 ? index.collapsed.text.length : positionOf(index.collapsed, next, 0);
}

export type Selected = { quote: Quote; range: Range } | { error: string };

/** The quote for a selection inside `root`, or null when the selection is not there or holds no quotable text. */
export function quoteFromRange(root: Element, range: Range): Selected | null {
  if (range.collapsed || !root.contains(range.commonAncestorContainer)) return null;
  const index = indexText(root);
  const found = quoteAt(index.collapsed.text, position(index, range.startContainer, range.startOffset), position(index, range.endContainer, range.endOffset));
  if (!found) return null;
  if (found.quote.text.length > MAX_QUOTE) return { error: `Select at most ${MAX_QUOTE.toLocaleString("en")} characters to comment on.` };
  return { quote: found.quote, range: rangeAt(index, found.start, found.end) ?? range };
}

/** The DOM range of collapsed text between `start` and `end`. */
function rangeAt(index: TextIndex, start: number, end: number): Range | null {
  const from = index.collapsed.origins[start];
  const to = index.collapsed.origins[end - 1];
  const a = from && index.nodes[from.piece];
  const b = to && index.nodes[to.piece];
  if (!a || !b) return null;
  const range = document.createRange();
  range.setStart(a, from.offset);
  range.setEnd(b, to.offset + 1);
  return range;
}

/** Where each quote is in the section, by id. Quotes that cannot be found (changed, or in a diagram) are left out. */
export function findRanges(root: Element, quotes: ReadonlyArray<{ id: string; quote: Quote }>): Map<string, Range> {
  const out = new Map<string, Range>();
  if (!quotes.length) return out;
  const index = indexText(root);
  for (const { id, quote } of quotes) {
    const at = locate(index.collapsed.text, quote);
    const range = at && rangeAt(index, at.start, at.end);
    if (range) out.set(id, range);
  }
  return out;
}

/** Draws ranges under a name with the CSS Custom Highlight API, where the browser has it. */
export function paint(name: string, ranges: ReadonlyArray<Range>) {
  if (typeof CSS === "undefined" || !("highlights" in CSS)) return;
  if (!ranges.length) return;
  const highlight = CSS.highlights.get(name) ?? new Highlight();
  for (const range of ranges) highlight.add(range);
  CSS.highlights.set(name, highlight);
  return () => {
    for (const range of ranges) highlight.delete(range);
    if (!highlight.size) CSS.highlights.delete(name);
  };
}

/** True when a range is drawn somewhere on screen (not in a hidden tab panel). */
export const visible = (range: Range) => range.getClientRects().length > 0;

/** Scrolls a passage into view: sideways in scrolling tables first, then the page, unless it is already in view. */
export function reveal(range: Range, smooth: boolean) {
  for (let el = range.startContainer.parentElement; el; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) {
      const r = range.getBoundingClientRect();
      const bounds = el.getBoundingClientRect();
      if (r.top < bounds.top || r.bottom > bounds.bottom) {
        el.scrollBy({ top: r.top - bounds.top - el.clientHeight / 3, behavior: smooth ? "smooth" : "instant" });
      }
      return;
    }
    if (el.scrollWidth <= el.clientWidth || !/auto|scroll/.test(getComputedStyle(el).overflowX)) continue;
    const r = range.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    if (r.left < box.left || r.right > box.right) el.scrollLeft += r.left - box.left - 24;
  }
  const rect = range.getBoundingClientRect();
  if (rect.top < 80 || rect.bottom > innerHeight - 40) window.scrollTo({ top: rect.top + scrollY - innerHeight / 3, behavior: smooth ? "smooth" : "auto" });
}

/** Scrolls `el` into view inside the nearest box around it that scrolls (a card, a panel), never the page. */
export function revealInBox(el: HTMLElement) {
  let box = el.parentElement;
  while (box && box !== document.body && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
  if (!box || box === document.body) return;
  const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  if (top < box.scrollTop) box.scrollTop = top;
  else if (top + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + el.offsetHeight - box.clientHeight;
}
