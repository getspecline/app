/**
 * Anchoring comments to text, as pure functions over strings. The browser side (`dom.ts`) turns a
 * section's rendered DOM into pieces of text; these functions collapse whitespace the way the server
 * does (`packages/markdown/src/quote.ts`: any run of whitespace is one space, trimmed), and map
 * between positions in that collapsed text and positions in the pieces.
 */

/** How much text around a quote is kept so a reader can find the same spot again (as on the server). */
export const QUOTE_CONTEXT = 32;
/** The contract's limit on a quote's text. */
export const MAX_QUOTE = 2000;

export interface Quote {
  text: string;
  prefix: string;
  suffix: string;
}

/** Where a character of the collapsed text came from: a piece and an offset in it. Spaces between blocks come from no piece (-1). */
export interface Origin {
  piece: number;
  offset: number;
}

export interface Collapsed {
  text: string;
  origins: Origin[];
}

const space = /\s/;

/**
 * Joins pieces of text (text nodes, and " " between blocks) into one string with every run of
 * whitespace as one space and no space at either end, remembering where each character came from.
 * A piece of `null` is a block boundary: a space that belongs to no piece.
 */
export function collapse(pieces: ReadonlyArray<string | null>): Collapsed {
  let text = "";
  const origins: Origin[] = [];
  pieces.forEach((piece, p) => {
    if (piece === null) {
      if (text && !text.endsWith(" ")) {
        text += " ";
        origins.push({ piece: -1, offset: 0 });
      }
      return;
    }
    for (let i = 0; i < piece.length; i++) {
      const c = piece[i]!;
      if (space.test(c)) {
        if (text && !text.endsWith(" ")) {
          text += " ";
          origins.push({ piece: p, offset: i });
        }
      } else {
        text += c;
        origins.push({ piece: p, offset: i });
      }
    }
  });
  if (text.endsWith(" ")) {
    text = text.slice(0, -1);
    origins.pop();
  }
  return { text, origins };
}

/**
 * The position in the collapsed text of a point in a piece (before the character at `offset`):
 * the first collapsed character at or after it. Used for selection boundaries.
 */
export function positionOf(collapsed: Collapsed, piece: number, offset: number): number {
  const { origins } = collapsed;
  for (let i = 0; i < origins.length; i++) {
    const o = origins[i]!;
    if (o.piece > piece || (o.piece === piece && o.offset >= offset)) return i;
  }
  return origins.length;
}

/** Same comparison as the server: one space for any run of whitespace, NFC, trimmed. */
export const normalize = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim();

/**
 * The quote for the collapsed text between `start` and `end`: the selected words without surrounding
 * spaces, and up to QUOTE_CONTEXT characters on either side. Null when nothing but space is selected.
 */
export function quoteAt(text: string, start: number, end: number): { quote: Quote; start: number; end: number } | null {
  let s = Math.max(0, Math.min(start, end));
  let e = Math.min(text.length, Math.max(start, end));
  while (s < e && text[s] === " ") s++;
  while (e > s && text[e - 1] === " ") e--;
  if (s === e) return null;
  return {
    quote: { text: text.slice(s, e), prefix: text.slice(Math.max(0, s - QUOTE_CONTEXT), s), suffix: text.slice(e, e + QUOTE_CONTEXT) },
    start: s,
    end: e,
  };
}

/** How many characters `a` and `b` share at their ends (`fromEnd`) or starts. */
const shared = (a: string, b: string, fromEnd: boolean) => {
  let n = 0;
  const max = Math.min(a.length, b.length);
  while (n < max && (fromEnd ? a[a.length - 1 - n] === b[b.length - 1 - n] : a[n] === b[n])) n++;
  return n;
};

/**
 * Finds a quote in the collapsed text. When the words occur more than once, the occurrence whose
 * surroundings best match the quote's prefix and suffix wins; on a tie, the first.
 */
export function locate(text: string, quote: Quote): { start: number; end: number } | null {
  const words = normalize(quote.text);
  if (!words) return null;
  const prefix = normalize(quote.prefix);
  const suffix = normalize(quote.suffix);
  let best: { start: number; score: number } | null = null;
  for (let at = text.indexOf(words); at >= 0; at = text.indexOf(words, at + 1)) {
    const before = text.slice(Math.max(0, at - prefix.length - 1), at).trimEnd();
    const after = text.slice(at + words.length, at + words.length + suffix.length + 1).trimStart();
    const score = shared(before, prefix, true) + shared(after, suffix, false);
    if (!best || score > best.score) best = { start: at, score };
  }
  return best ? { start: best.start, end: best.start + words.length } : null;
}

/**
 * Lays out cards beside the text: each wants to sit at its anchor's height, but never overlaps the one
 * above. Returns each card's top, in the order given (sorted by anchor first).
 */
export function stack(items: ReadonlyArray<{ top: number; height: number }>, gap: number): number[] {
  const order = items.map((_, i) => i).sort((a, b) => items[a]!.top - items[b]!.top);
  const out: number[] = items.map(() => 0);
  let floor = -Infinity;
  for (const i of order) {
    const top = Math.max(items[i]!.top, floor);
    out[i] = top;
    floor = top + items[i]!.height + gap;
  }
  return out;
}

/**
 * Pulls a card stack up so the focused card sits at its anchor: cards above it are pushed upward
 * instead of it being pushed down, as long as nothing goes above 0.
 */
export function stackAround(items: ReadonlyArray<{ top: number; height: number }>, gap: number, focus: number): number[] {
  const tops = stack(items, gap);
  if (focus < 0 || focus >= items.length) return tops;
  const order = items.map((_, i) => i).sort((a, b) => items[a]!.top - items[b]!.top);
  const at = order.indexOf(focus);
  tops[focus] = items[focus]!.top;
  // Below: push down from the focused card.
  let floor = tops[focus]! + items[focus]!.height + gap;
  for (const i of order.slice(at + 1)) {
    tops[i] = Math.max(items[i]!.top, floor);
    floor = tops[i]! + items[i]!.height + gap;
  }
  // Above: push up from the focused card.
  let ceiling = tops[focus]! - gap;
  for (const i of order.slice(0, at).reverse()) {
    tops[i] = Math.min(tops[i]!, ceiling - items[i]!.height);
    ceiling = tops[i]! - gap;
  }
  // Never above the column's top: then the plain stack is the best there is.
  return order.length && tops[order[0]!]! < 0 ? stack(items, gap) : tops;
}
