import type { CommentThread, Quote } from "@specline/contract";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { stackAround } from "./anchor";
import { findRanges, hits, paint, quoteFromRange, reveal, type Selected, visible } from "./dom";
import { Bubble, type CommentActions, Composer, QuoteLine, ThreadCard } from "./Thread";

/** From this width threads sit in a column beside the text; below it they open in a sheet. */
const WIDE = "(min-width: 1200px)";
const GAP = 12;

interface Draft {
  quote: Quote | null;
  range: Range | null;
}

type Offer = Selected & { x: number; y: number };

interface Tools {
  commentOnSection: () => void;
  resolved: number;
  showResolved: boolean;
  setShowResolved: (show: boolean) => void;
}

const ToolsContext = createContext<Tools | null>(null);

function useMedia(query: string) {
  const [match, setMatch] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatch(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return match;
}

/** The section's quiet comment controls: comment on the whole section, and show resolved threads when there are any. */
export function CommentTools() {
  const tools = useContext(ToolsContext);
  if (!tools) return null;
  return (
    <div className="c-section-tools">
      {tools.resolved ? (
        <button type="button" aria-pressed={tools.showResolved} onClick={() => tools.setShowResolved(!tools.showResolved)}>
          {tools.showResolved ? "Hide resolved" : `${tools.resolved} resolved`}
        </button>
      ) : null}
      <button type="button" onClick={tools.commentOnSection} title="Comment on this section">
        <Bubble /> Comment
      </button>
    </div>
  );
}

/** Orders threads as they appear in the text: general threads (on the whole spec) first, then those without a passage. */
const inTextOrder = (threads: ReadonlyArray<CommentThread>, ranges: Map<string, Range>) =>
  [...threads].sort((a, b) => {
    if ((a.part === null) !== (b.part === null)) return a.part === null ? -1 : 1;
    const ra = ranges.get(a.id);
    const rb = ranges.get(b.id);
    if (!ra || !rb) return (ra ? 1 : 0) - (rb ? 1 : 0);
    return ra.compareBoundaryPoints(Range.START_TO_START, rb);
  });

/**
 * Wraps a section's content with its comments. Selecting text offers "Comment"; quoted passages of open
 * threads are highlighted; threads sit beside the text on wide screens and in a sheet on narrow ones.
 * The text to anchor to is the element marked `data-comment-root` inside the children.
 * With no threads, it adds nothing to the page but the selection offer.
 */
export function Commentable({ threads, focused, onFocus, actions, children }: { threads: ReadonlyArray<CommentThread>; focused?: string; onFocus: (id: string | undefined) => void; actions: CommentActions; children: ReactNode }) {
  const wide = useMedia(WIDE);
  const box = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLElement>(null);
  const slots = useRef(new Map<string, HTMLDivElement>());
  const [showResolved, setShowResolved] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [sheet, setSheet] = useState(false);
  const [ranges, setRanges] = useState(() => new Map<string, Range>());
  const [tick, setTick] = useState(0);
  const [tops, setTops] = useState<Record<string, number>>({});
  const scrollTo = useRef<string | undefined>(focused);

  const root = useCallback(() => box.current?.querySelector("[data-comment-root]") ?? box.current, []);
  const shown = useMemo(() => inTextOrder(threads.filter((t) => showResolved || !t.resolved || t.id === focused), ranges), [threads, showResolved, focused, ranges]);
  const resolved = threads.filter((t) => t.resolved).length;

  // Where each quote is. Recomputed when the quotes change or the rendered text does (diagrams, tabs in viewers).
  const quotes = threads.filter((t) => t.quote && !t.outdated).map((t) => ({ id: t.id, quote: t.quote! }));
  const quoteKey = JSON.stringify(quotes);
  useLayoutEffect(() => {
    const el = root();
    if (el) setRanges(findRanges(el, JSON.parse(quoteKey) as typeof quotes));
  }, [quoteKey, tick, root]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let frame = 0;
    const bump = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setTick((t) => t + 1));
    };
    const mutations = new MutationObserver(bump);
    mutations.observe(el, { childList: true, subtree: true, characterData: true });
    const sizes = new ResizeObserver(bump);
    sizes.observe(el);
    window.addEventListener("resize", bump);
    return () => {
      cancelAnimationFrame(frame);
      mutations.disconnect();
      sizes.disconnect();
      window.removeEventListener("resize", bump);
    };
  }, []);

  // Highlights: open threads' passages, the focused one stronger, and the passage being commented on.
  useEffect(() => {
    const open = threads.filter((t) => !t.resolved && t.id !== focused).flatMap((t) => (ranges.has(t.id) ? [ranges.get(t.id)!] : []));
    const focus = focused && ranges.get(focused);
    paint("comment", open);
    paint("comment-focus", focus ? [focus] : []);
    paint("comment-draft", draft?.range ? [draft.range] : []);
  }, [threads, ranges, focused, draft]);
  useEffect(() => () => ["comment", "comment-focus", "comment-draft"].forEach((n) => paint(n, [])), []);

  // Selecting text in the section offers to comment on it.
  useEffect(() => {
    let timer = 0;
    const check = () => {
      const el = root();
      const selection = getSelection();
      if (!el || !selection || selection.isCollapsed || !selection.rangeCount) return setOffer(null);
      const range = selection.getRangeAt(0);
      const selected = quoteFromRange(el, range);
      if (!selected) return setOffer(null);
      const rects = range.getClientRects();
      const last = rects[rects.length - 1] ?? range.getBoundingClientRect();
      setOffer({ ...selected, x: last.right + scrollX, y: last.bottom + scrollY });
    };
    const onChange = () => {
      clearTimeout(timer);
      timer = window.setTimeout(check, 200);
    };
    document.addEventListener("selectionchange", onChange);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", onChange);
    };
  }, [root]);

  // Escape closes what is open, most recent first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (offer) setOffer(null);
      else if (draft) setDraft(null);
      else if (sheet) setSheet(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [offer, draft, sheet]);

  const startDraft = (next: Draft) => {
    setDraft(next);
    setOffer(null);
    getSelection()?.removeAllRanges();
    onFocus(undefined);
    if (!wide) setSheet(true);
  };

  // Opening the column narrows the text, which can move the passage being commented on out of view.
  useEffect(() => {
    const range = draft?.range;
    if (!range) return;
    const frame = requestAnimationFrame(() => visible(range) && reveal(range, false));
    return () => cancelAnimationFrame(frame);
  }, [draft]);

  const focus = (id: string, scroll: boolean) => {
    if (scroll) scrollTo.current = id;
    onFocus(id);
  };

  // Brings the focused thread's passage into view when asked to (a deep link, or picking a thread from the list).
  useEffect(() => {
    const id = scrollTo.current;
    if (!id || id !== focused || !threads.some((t) => t.id === id)) return;
    scrollTo.current = undefined;
    const range = ranges.get(id);
    if (range && visible(range)) reveal(range, true);
    else if (wide) {
      slots.current.get(id)?.scrollIntoView({ block: "center", behavior: "smooth" });
    } else {
      setSheet(true);
    }
  }, [focused, ranges, threads, wide]);

  // The focused thread went away (deleted here or by someone else): stop pointing at it.
  const known = useRef(new Set<string>());
  useEffect(() => {
    if (focused && known.current.has(focused) && !threads.some((t) => t.id === focused)) onFocus(undefined);
    known.current = new Set(threads.map((t) => t.id));
  }, [threads, focused, onFocus]);

  // A deep link: keep the passage in view while diagrams above it are still drawing, until the reader scrolls.
  const linked = useRef(focused ? Date.now() + 3000 : 0);
  useEffect(() => {
    const stop = () => (linked.current = 0);
    addEventListener("wheel", stop, { once: true });
    addEventListener("touchstart", stop, { once: true });
    return () => {
      removeEventListener("wheel", stop);
      removeEventListener("touchstart", stop);
    };
  }, []);
  useEffect(() => {
    const range = focused && ranges.get(focused);
    if (range && Date.now() < linked.current && visible(range)) reveal(range, false);
  }, [focused, ranges]);

  const threadAt = (x: number, y: number) => shown.find((t) => !t.resolved && ranges.has(t.id) && hits(ranges.get(t.id)!, x, y));

  // The column beside the text: each card at its passage's height, never overlapping.
  const railShown = wide && (shown.length > 0 || draft !== null);
  const items = [...(draft ? [{ key: "draft", range: draft.range }] : []), ...shown.map((t) => ({ key: t.id, range: ranges.get(t.id) ?? null }))];
  useLayoutEffect(() => {
    if (!railShown || !rail.current) return;
    const origin = rail.current.getBoundingClientRect().top;
    const measured = items.map((item) => ({
      top: item.range && visible(item.range) ? Math.max(0, item.range.getBoundingClientRect().top - origin - 4) : 0,
      height: slots.current.get(item.key)?.offsetHeight ?? 0,
    }));
    const at = stackAround(measured, GAP, items.findIndex((i) => i.key === (draft ? "draft" : focused)));
    const next = Object.fromEntries(items.map((item, i) => [item.key, Math.round(at[i]!)]));
    if (JSON.stringify(next) !== JSON.stringify(tops)) setTops(next);
  });
  useEffect(() => {
    if (!railShown) return;
    const sizes = new ResizeObserver(() => setTick((t) => t + 1));
    for (const el of slots.current.values()) sizes.observe(el);
    return () => sizes.disconnect();
  }, [railShown, items.length, focused]);
  const railHeight = Math.max(0, ...items.map((i) => (tops[i.key] ?? 0) + (slots.current.get(i.key)?.offsetHeight ?? 0)));

  const slot = (key: string) => (el: HTMLDivElement | null) => {
    if (el) slots.current.set(key, el);
    else slots.current.delete(key);
  };

  const draftCard = draft ? (
    <section className="c-thread c-draft" aria-label="New comment">
      <QuoteLine quote={draft.quote} />
      <Composer
        autoFocus
        label="Comment"
        placeholder={draft.quote ? "Comment on this passage…" : "Comment on this section…"}
        submit="Comment"
        onCancel={() => setDraft(null)}
        onSubmit={async (body) => {
          const id = await actions.start(draft.quote, body);
          setDraft(null);
          onFocus(id);
        }}
      />
    </section>
  ) : null;

  const card = (t: CommentThread) => (
    <ThreadCard
      thread={t}
      focused={t.id === focused}
      actions={actions}
      onFocus={() => focus(t.id, wide)}
      onShowPassage={() => {
        onFocus(t.id);
        if (!wide) setSheet(false);
        const range = ranges.get(t.id);
        if (range && visible(range)) reveal(range, true);
      }}
    />
  );

  const tools: Tools = { commentOnSection: () => startDraft({ quote: null, range: null }), resolved, showResolved, setShowResolved };

  return (
    <ToolsContext.Provider value={tools}>
      <div className="c-layout" data-rail={railShown || undefined}>
        <div
          ref={box}
          className="c-text"
          onClick={(e) => {
            if (!getSelection()?.isCollapsed) return;
            const t = threadAt(e.clientX, e.clientY);
            // Clicking elsewhere in the text folds the open thread.
            if (!t) return focused && !(e.target as Element).closest("a, button") ? onFocus(undefined) : undefined;
            onFocus(t.id);
            if (!wide) setSheet(true);
          }}
          onMouseMove={(e) => {
            const over = ranges.size > 0 && threadAt(e.clientX, e.clientY) !== undefined;
            e.currentTarget.style.cursor = over ? "pointer" : "";
          }}
        >
          {children}
        </div>
        {railShown ? (
          <aside ref={rail} className="c-rail" aria-label="Comments" style={{ minHeight: railHeight }}>
            {draft ? <div ref={slot("draft")} className="c-slot" style={{ top: tops.draft ?? 0 }}>{draftCard}</div> : null}
            {shown.map((t) => (
              <div key={t.id} ref={slot(t.id)} className="c-slot" style={{ top: tops[t.id] ?? 0 }}>{card(t)}</div>
            ))}
          </aside>
        ) : null}
      </div>

      {!wide && shown.length && !sheet ? (
        <button type="button" className="c-fab" onClick={() => setSheet(true)} aria-label={`${shown.length} comment${shown.length === 1 ? "" : "s"}`}>
          <Bubble /> {shown.length}
        </button>
      ) : null}
      {!wide && sheet ? (
        <div className="c-sheet" role="dialog" aria-label="Comments">
          <header>
            <h2>Comments</h2>
            <button type="button" className="c-close" aria-label="Close" onClick={() => setSheet(false)}>×</button>
          </header>
          <div className="c-sheet-list">
            {draftCard}
            {shown.map((t) => <div key={t.id} ref={slot(t.id)}>{card(t)}</div>)}
            {!draft && !shown.length ? <p className="c-empty">No comments here yet. Select text to comment on it.</p> : null}
          </div>
        </div>
      ) : null}

      {offer
        ? createPortal(
            "error" in offer ? (
              <p className="c-offer c-offer-error" role="alert" style={{ left: Math.max(8, Math.min(offer.x - 20, document.documentElement.clientWidth - 260)), top: offer.y + 8 }}>{offer.error}</p>
            ) : (
              <button
                type="button"
                className="c-offer"
                style={{ left: Math.max(8, Math.min(offer.x - 20, document.documentElement.clientWidth - 120)), top: offer.y + 8 }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => startDraft({ quote: offer.quote, range: offer.range })}
              >
                <Bubble /> Comment
              </button>
            ),
            document.body,
          )
        : null}
    </ToolsContext.Provider>
  );
}
