import type { CommentThread, Quote } from "@specline/contract";
import { createContext, type PointerEvent, type ReactNode, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { findRanges, paint, quoteFromRange, reveal, revealInBox, type Selected, visible } from "./dom";
import { hitTest, place, type Side } from "./overlay";
import { Bubble, type CommentActions, Composer, QuoteLine, ThreadCard } from "./Thread";

/** How long the pointer rests on a passage before its card opens, and how long the card waits after the pointer leaves. */
const OPEN_DELAY = 120;
const CLOSE_DELAY = 300;

interface Draft {
  quote: Quote | null;
  range: Range | null;
  /** On the whole spec rather than this section. */
  general?: boolean;
}

type Offer = Selected & { x: number; y: number };

const ToolsContext = createContext<{ commentOnSection: () => void; commentOnSpec?: () => void } | null>(null);

/** The section's quiet comment controls: comment on the whole section, or on the whole spec. */
export function CommentTools() {
  const tools = useContext(ToolsContext);
  if (!tools) return null;
  return (
    <div className="c-section-tools">
      <button type="button" onClick={tools.commentOnSection} title="Comment on this section">
        <Bubble /> Comment
      </button>
      {tools.commentOnSpec ? (
        <button type="button" onClick={tools.commentOnSpec} title="Comment on the whole spec">
          <svg viewBox="0 0 16 16" aria-hidden="true" className="c-bubble"><path d="M4.5 1.5h5L13 5v8.5a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1Z" fill="currentColor" /></svg> On the whole spec
        </button>
      ) : null}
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

/** Marks the overlays, so a click inside one does not count as a click elsewhere. */
const OVERLAY = { "data-comment-overlay": "" };

/**
 * Wraps a section's content with its comments, without taking any of its width. Quoted passages of
 * open threads are highlighted; hovering one shows its thread as a card beside it, and clicking pins
 * the card open. Selecting text offers "Comment". A button in the corner opens a panel with every
 * thread of the section, including those with no passage on screen and resolved ones.
 * The text to anchor to is the element marked `data-comment-root` inside the children.
 * With no threads, it adds nothing to the page but the selection offer.
 */
export function Commentable({ threads, focused, onFocus, actions, children }: { threads: ReadonlyArray<CommentThread>; focused?: string; onFocus: (id: string | undefined) => void; actions: CommentActions; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [panel, setPanel] = useState(false);
  const [hovered, setHovered] = useState<string | undefined>();
  const [located, setLocated] = useState<{ key: string; ranges: Map<string, Range> } | null>(null);
  const [tick, setTick] = useState(0);
  const revealed = useRef<string | undefined>(undefined);
  const focusPop = useRef(false);

  const root = useCallback(() => box.current?.querySelector("[data-comment-root]") ?? box.current, []);

  // Where each quote is. Recomputed when the quotes change or the rendered text does (diagrams, tabs in viewers).
  const quotes = threads.filter((t) => t.quote && !t.outdated).map((t) => ({ id: t.id, quote: t.quote! }));
  const quoteKey = JSON.stringify(quotes);
  useLayoutEffect(() => {
    const el = root();
    if (el) setLocated({ key: quoteKey, ranges: findRanges(el, JSON.parse(quoteKey) as typeof quotes) });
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

  // Until the quotes are located, no thread counts as having no passage (it would flash the panel open).
  const ready = located?.key === quoteKey;
  const ranges = useMemo(() => located?.ranges ?? new Map<string, Range>(), [located]);
  /** A thread's passage when it is on screen: its card opens there. Threads without one open in the panel. */
  const anchorOf = (id: string | undefined) => {
    const range = id ? ranges.get(id) : undefined;
    return range && visible(range) ? range : undefined;
  };

  const ordered = useMemo(() => inTextOrder(threads, ranges), [threads, ranges]);
  const open = ordered.filter((t) => !t.resolved);
  const resolved = ordered.filter((t) => t.resolved);
  const focusedThread = focused ? threads.find((t) => t.id === focused) : undefined;
  const pinned = focusedThread && anchorOf(focusedThread.id) ? focusedThread : undefined;
  const panelOpen = panel || (draft !== null && draft.range === null) || (ready && focusedThread !== undefined && !pinned);

  // The card beside the text: the passage being commented on, else the pinned thread, else the hovered one.
  const popDraft = draft?.range && visible(draft.range) ? draft : null;
  const hoverThread = !pinned && !draft && hovered && anchorOf(hovered) ? threads.find((t) => t.id === hovered && !t.resolved) : undefined;
  const popThread = popDraft ? undefined : (pinned ?? hoverThread);
  const popRange = popDraft ? popDraft.range : popThread ? ranges.get(popThread.id) : undefined;
  const popKey = popDraft ? "draft" : popThread?.id;

  // Highlights: open threads' passages, the one whose card is open (or that is focused) stronger, and the passage being commented on.
  useEffect(() => {
    const strongId = popThread?.id ?? focused;
    const strong = strongId ? ranges.get(strongId) : undefined;
    // Several sections share the browser's highlight registry on one page.
    const clear = [
      paint("comment", open.filter((t) => t.id !== strongId && ranges.has(t.id)).map((t) => ranges.get(t.id)!)),
      paint("comment-focus", strong ? [strong] : []),
      paint("comment-draft", draft?.range ? [draft.range] : []),
    ];
    return () => clear.forEach(remove => remove?.());
  });

  /** The highlighted passage under a point: open threads, and the focused one even when resolved. */
  const threadAt = (x: number, y: number) =>
    hitTest(
      threads.filter((t) => (!t.resolved || t.id === focused) && ranges.has(t.id)).map((t) => ({ id: t.id, rects: ranges.get(t.id)!.getClientRects() })),
      x,
      y,
    );
  const latest = useRef({ threadAt, focused });
  latest.current = { threadAt, focused };

  // Hovering: a card opens after the pointer rests on a passage, and closes a moment after it leaves both.
  const timer = useRef(0);
  const pending = useRef<{ id: string | undefined } | null>(null);
  const want = (id: string | undefined) => {
    if (id === hovered) {
      clearTimeout(timer.current);
      pending.current = null;
      return;
    }
    if (pending.current && pending.current.id === id) return;
    clearTimeout(timer.current);
    pending.current = { id };
    timer.current = window.setTimeout(() => {
      pending.current = null;
      setHovered(id);
    }, id ? OPEN_DELAY : CLOSE_DELAY);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  // Hit-testing every line box on each pointer move is too much: at most once a frame.
  const frame = useRef(0);
  const point = useRef({ x: 0, y: 0 });
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch" || !ranges.size) return;
    point.current = { x: e.clientX, y: e.clientY };
    if (frame.current) return;
    const el = e.currentTarget;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const id = threadAt(point.current.x, point.current.y);
      el.style.cursor = id ? "pointer" : "";
      want(id);
    });
  };

  // Selecting text in the section offers to comment on it.
  useEffect(() => {
    let wait = 0;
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
      clearTimeout(wait);
      wait = window.setTimeout(check, 200);
    };
    document.addEventListener("selectionchange", onChange);
    document.addEventListener("scroll", onChange, true);
    return () => {
      clearTimeout(wait);
      document.removeEventListener("selectionchange", onChange);
      document.removeEventListener("scroll", onChange, true);
    };
  }, [root]);

  // Escape closes what is open, most recent first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (offer) setOffer(null);
      else if (draft) setDraft(null);
      else if (focused || hovered) {
        // The pointer may still rest on the passage: close its card too, until it moves.
        clearTimeout(timer.current);
        pending.current = null;
        setHovered(undefined);
        if (focused) onFocus(undefined);
      } else if (panel) setPanel(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [offer, draft, focused, hovered, panel, onFocus]);

  // Clicking elsewhere closes the pinned card and the panel. Clicking another passage pins that one instead.
  useEffect(() => {
    if (!pinned && !panelOpen) return;
    const onDown = (e: globalThis.PointerEvent) => {
      const target = e.target as Element;
      if (target.closest("[data-comment-overlay]")) return;
      if (box.current?.contains(target) && latest.current.threadAt(e.clientX, e.clientY)) return;
      setPanel(false);
      if (latest.current.focused) onFocus(undefined);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [pinned, panelOpen, onFocus]);

  const startDraft = (next: Draft) => {
    setDraft(next);
    focusPop.current = next.range !== null;
    setOffer(null);
    setHovered(undefined);
    getSelection()?.removeAllRanges();
    onFocus(undefined);
  };

  const pin = (id: string) => {
    setHovered(undefined);
    onFocus(id);
  };

  /** Opens a thread from the panel: beside its passage when it has one on screen, else in the panel. */
  const show = (id: string) => {
    const range = anchorOf(id);
    if (!range) return onFocus(id);
    setPanel(false);
    focusPop.current = true;
    reveal(range, true);
    pin(id);
  };

  const closePanel = () => {
    setPanel(false);
    if (focusedThread && !pinned) onFocus(undefined);
  };

  // A deep link brings the focused thread's passage into view; one without a passage opens in the panel.
  useEffect(() => {
    const id = focused;
    if (!id) { revealed.current = undefined; return; }
    if (id === revealed.current || !ready || !threads.some((t) => t.id === id)) return;
    revealed.current = id;
    const range = ranges.get(id);
    if (range && visible(range)) reveal(range, true);
  }, [focused, ready, ranges, threads]);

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

  // The card floats over the page next to its passage, inside the viewport; placed again whenever it or the text changes size.
  const popAt = useRef(popRange);
  popAt.current = popRange;
  // The side the card for this passage was first placed on; it keeps it while it grows or shrinks.
  const popSide = useRef<{ range: unknown; side: Side } | null>(null);
  const placePop = useCallback(() => {
    const el = pop.current;
    const rect = popAt.current?.getBoundingClientRect();
    if (!el || !rect || (!rect.width && !rect.height)) return;
    // Measured at its own height, not at what an earlier placement cut it to.
    el.style.height = "";
    const height = el.offsetHeight;
    const kept = popSide.current && popSide.current.range === popAt.current ? popSide.current.side : undefined;
    const at = place(rect, { width: el.offsetWidth, height }, { width: document.documentElement.clientWidth, height: innerHeight }, kept);
    popSide.current = { range: popAt.current, side: at.side };
    el.style.left = `${at.left + scrollX}px`;
    el.style.top = `${at.top + scrollY}px`;
    if (at.height < height) el.style.height = `${at.height}px`;
    // Cut to the room it has, it scrolls: keep an open list of people to mention in view.
    const people = el.querySelector<HTMLElement>(".c-mentions");
    if (people) revealInBox(people);
    el.style.visibility = "visible";
    // Focus waits for the card to be placed: a hidden card cannot take it, and an unplaced one would scroll the page.
    if (focusPop.current) {
      focusPop.current = false;
      (el.querySelector<HTMLElement>(".c-draft textarea") ?? el).focus({ preventScroll: true });
    }
  }, []);
  useLayoutEffect(placePop);
  useEffect(() => {
    const el = pop.current;
    if (!el) return;
    const sizes = new ResizeObserver(placePop);
    sizes.observe(el);
    document.addEventListener("scroll", placePop, true);
    return () => {
      sizes.disconnect();
      document.removeEventListener("scroll", placePop, true);
    };
  }, [popKey, placePop]);

  // Opened from the button, the panel takes the focus (the button goes away), unless something in it already has it.
  useEffect(() => {
    const el = panelRef.current;
    if (panelOpen && el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
  }, [panelOpen]);

  const draftCard = draft ? (
    <section className="c-thread c-draft" aria-label="New comment">
      {draft.general ? <p className="c-on c-general">On the whole spec</p> : <QuoteLine quote={draft.quote} />}
      <Composer
        autoFocus
        label="Comment"
        placeholder={draft.general ? "Comment on the whole spec…" : draft.quote ? "Comment on this passage…" : "Comment on this section…"}
        submit="Comment"
        onCancel={() => setDraft(null)}
        onSubmit={async (body) => {
          const id = draft.general && actions.startGeneral ? await actions.startGeneral(body) : await actions.start(draft.quote, body);
          setDraft(null);
          onFocus(id);
        }}
      />
    </section>
  ) : null;

  const listed = (t: CommentThread) => (
    <ThreadCard key={t.id} thread={t} focused={t.id === focused && t !== pinned} actions={actions} onFocus={() => show(t.id)} onShowPassage={() => show(t.id)} />
  );

  return (
    <ToolsContext.Provider value={{ commentOnSection: () => startDraft({ quote: null, range: null }), commentOnSpec: actions.startGeneral ? () => startDraft({ quote: null, range: null, general: true }) : undefined }}>
      <div
        ref={box}
        onClick={(e) => {
          if (!getSelection()?.isCollapsed) return;
          const id = threadAt(e.clientX, e.clientY);
          if (id) pin(id);
        }}
        onPointerMove={onPointerMove}
        onPointerLeave={(e) => e.pointerType !== "touch" && want(undefined)}
      >
        {children}
      </div>

      {popKey
        ? createPortal(
            <div
              key={popKey}
              ref={pop}
              {...OVERLAY}
              className="c-pop"
              tabIndex={-1}
              style={{ visibility: "hidden" }}
              onPointerEnter={() => want(hovered)}
              onPointerLeave={(e) => e.pointerType !== "touch" && want(undefined)}
            >
              {popDraft ? (
                draftCard
              ) : (
                <ThreadCard
                  thread={popThread!}
                  focused={popThread === pinned}
                  actions={actions}
                  onFocus={() => pin(popThread!.id)}
                  onShowPassage={() => {
                    pin(popThread!.id);
                    if (popRange) reveal(popRange, true);
                  }}
                />
              )}
            </div>,
            document.body,
          )
        : null}

      {threads.length && !panelOpen ? (
        <button
          type="button"
          {...OVERLAY}
          className="c-fab"
          onClick={() => {
            if (pinned) onFocus(undefined);
            setPanel(true);
          }}
          aria-label={`Comments: ${open.length} open, ${resolved.length} resolved`}
        >
          <Bubble /> {open.length || `${resolved.length} resolved`}
        </button>
      ) : null}
      {panelOpen ? (
        <div ref={panelRef} {...OVERLAY} className="c-panel" role="dialog" aria-label="Comments" tabIndex={-1}>
          <header>
            <h2>Comments</h2>
            <button type="button" className="c-close" aria-label="Close" onClick={closePanel}>×</button>
          </header>
          <div className="c-panel-list">
            {draft && !draft.range ? draftCard : null}
            {open.map(listed)}
            {resolved.length ? <h3 className="c-group">Resolved</h3> : null}
            {resolved.map(listed)}
            {!draft && !threads.length ? <p className="c-empty">No comments here yet. Select text to comment on it.</p> : null}
          </div>
        </div>
      ) : null}

      {offer
        ? createPortal(
            "error" in offer ? (
              <p {...OVERLAY} className="c-offer c-offer-error" role="alert" style={{ left: Math.max(8, Math.min(offer.x - 20, document.documentElement.clientWidth - 260)), top: offer.y + 8 }}>{offer.error}</p>
            ) : (
              <button
                type="button"
                {...OVERLAY}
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
