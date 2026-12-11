import type { RootContent } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

/**
 * One top-level block of the new document, or of the old one when it was removed.
 * `markdown` is the block's exact source; `before` is the old source of a changed block.
 * Mermaid diagrams (`code` blocks with lang `mermaid`) can be `changed`, but callers show them
 * whole, before and after, and never word-diff them.
 */
export interface DiffBlock {
  status: "added" | "changed" | "removed" | "same";
  markdown: string;
  before?: string;
}

export interface PassSummary {
  added: number;
  changed: number;
  removed: number;
}

/** Below this share of words in common, a rewritten block counts as removed and added instead of changed. */
const CHANGED_SIMILARITY = 0.5;

interface Block {
  node: RootContent;
  markdown: string;
  /** What two blocks are compared by: the source with any run of whitespace as one space. */
  key: string;
}

function blocks(markdown: string): Block[] {
  return unified()
    .use(remarkParse)
    .use(remarkGfm)
    .parse(markdown)
    .children.map((node) => {
      const source = markdown.slice(node.position!.start.offset!, node.position!.end.offset!);
      return { node, markdown: source, key: source.replace(/\s+/g, " ").trim() };
    });
}

/** Pairs of indexes, in order, of a longest common subsequence of `a` and `b`. */
function lcs<T>(a: readonly T[], b: readonly T[], same: (x: T, y: T) => boolean): Array<[number, number]> {
  const lengths = Array.from({ length: a.length + 1 }, () => Array.from({ length: b.length + 1 }, () => 0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i]![j] = same(a[i]!, b[j]!) ? lengths[i + 1]![j + 1]! + 1 : Math.max(lengths[i + 1]![j]!, lengths[i]![j + 1]!);
    }
  }
  const pairs: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (same(a[i]!, b[j]!)) pairs.push([i++, j++]);
    else if (lengths[i + 1]![j]! >= lengths[i]![j + 1]!) i++;
    else j++;
  }
  return pairs;
}

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Words two texts share, divided by the word count of the longer one. */
function similarity(a: string, b: string): number {
  const left = words(a);
  const right = words(b);
  if (left.length === 0 && right.length === 0) return 1;
  const counts = new Map<string, number>();
  for (const word of left) counts.set(word, (counts.get(word) ?? 0) + 1);
  let shared = 0;
  for (const word of right) {
    const count = counts.get(word) ?? 0;
    if (count > 0) {
      shared++;
      counts.set(word, count - 1);
    }
  }
  return shared / Math.max(left.length, right.length);
}

function sameKind(a: RootContent, b: RootContent): boolean {
  if (a.type !== b.type) return false;
  if (a.type === "code" && b.type === "code") return (a.lang ?? null) === (b.lang ?? null);
  return true;
}

/**
 * Compares two versions of a Markdown document block by block, in the new document's order.
 * A removed block sits where it used to be. With no old version, every block is added.
 */
export function diffBlocks(before: string | null, after: string): DiffBlock[] {
  const next = blocks(after);
  if (before === null) return next.map((block) => ({ status: "added", markdown: block.markdown }));
  const previous = blocks(before);

  const out: DiffBlock[] = [];
  const anchors = [...lcs(previous, next, (a, b) => a.key === b.key), [previous.length, next.length] as [number, number]];
  let i = 0;
  let j = 0;
  for (const [anchorOld, anchorNew] of anchors) {
    const removed = previous.slice(i, anchorOld);
    const added = next.slice(j, anchorNew);

    // Pair each added block with the first later removed block that is a rewrite of it.
    const pairOf = new Map<number, number>();
    let from = 0;
    added.forEach((block, a) => {
      for (let r = from; r < removed.length; r++) {
        const old = removed[r]!;
        if (sameKind(old.node, block.node) && similarity(old.key, block.key) >= CHANGED_SIMILARITY) {
          pairOf.set(a, r);
          from = r + 1;
          return;
        }
      }
    });

    let flushed = 0;
    const flushTo = (end: number) => {
      for (; flushed < end; flushed++) out.push({ status: "removed", markdown: removed[flushed]!.markdown });
    };
    const pairs = [...pairOf.values()];
    added.forEach((block, a) => {
      const r = pairOf.get(a);
      // Removed blocks come before what follows them, up to the next block that was rewritten.
      flushTo(r ?? pairs.find((p) => p >= flushed) ?? removed.length);
      if (r === undefined) {
        out.push({ status: "added", markdown: block.markdown });
      } else {
        out.push({ status: "changed", markdown: block.markdown, before: removed[r]!.markdown });
        flushed = r + 1;
      }
    });
    flushTo(removed.length);

    if (anchorNew < next.length) out.push({ status: "same", markdown: next[anchorNew]!.markdown });
    i = anchorOld + 1;
    j = anchorNew + 1;
  }
  return out;
}

/** How many blocks a revision added, changed and removed. Headings count like any other block. */
export function summarise(blocks: ReadonlyArray<DiffBlock>): PassSummary {
  const summary: PassSummary = { added: 0, changed: 0, removed: 0 };
  for (const block of blocks) if (block.status !== "same") summary[block.status]++;
  return summary;
}

type WordOp = { op: "same" | "ins" | "del"; text: string };

/**
 * A word-level diff of two texts. Joining the `same` and `ins` parts gives `after`;
 * joining the `same` and `del` parts gives `before`.
 */
export function diffWords(before: string, after: string): WordOp[] {
  const a = before.match(/\s+|\S+/g) ?? [];
  const b = after.match(/\s+|\S+/g) ?? [];
  const ops: WordOp[] = [];
  let i = 0;
  let j = 0;
  for (const [x, y] of [...lcs(a, b, (p, q) => p === q), [a.length, b.length] as [number, number]]) {
    while (i < x) ops.push({ op: "del", text: a[i++]! });
    while (j < y) ops.push({ op: "ins", text: b[j++]! });
    if (x < a.length) ops.push({ op: "same", text: a[x]! });
    i = x + 1;
    j = y + 1;
  }

  // A space kept between two edits reads better as part of them: "del a b, ins c d", not "a|c, space, b|d".
  const tokens = ops.flatMap((token, k): WordOp[] => {
    const prev = ops[k - 1];
    const following = ops[k + 1];
    const between = prev && following && prev.op !== "same" && following.op !== "same";
    return token.op === "same" && /^\s+$/.test(token.text) && between
      ? [
          { op: "del", text: token.text },
          { op: "ins", text: token.text },
        ]
      : [token];
  });

  // Within each run of edits, deletions come before insertions; then neighbours with the same op are merged.
  const merged: WordOp[] = [];
  for (let k = 0; k < tokens.length; ) {
    if (tokens[k]!.op === "same") {
      push(merged, tokens[k++]!);
      continue;
    }
    const run: WordOp[] = [];
    while (k < tokens.length && tokens[k]!.op !== "same") run.push(tokens[k++]!);
    for (const token of run) if (token.op === "del") push(merged, token);
    for (const token of run) if (token.op === "ins") push(merged, token);
  }
  return merged;
}

function push(ops: WordOp[], token: WordOp) {
  const last = ops[ops.length - 1];
  if (last && last.op === token.op) last.text += token.text;
  else ops.push({ ...token });
}
