import { useEffect, useMemo, useRef, useState } from "react";
import { Mermaid, parseDiagram } from "../Mermaid";
import { type SeqItem, type SeqModel, toSequence } from "./sequence";

const HEADER = 64;
const BOX_LABEL = 26;
const STEP_MS = 420;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface SequenceDb {
  getActors(): Map<string, { name: string; description: string; type: string }>;
  getActorKeys(): string[];
  getBoxes(): { name: string; actorKeys: string[] }[];
  getMessages(): { from?: string; to?: string; message: string | { start: number; step: number; visible: boolean }; type?: number; placement?: string | number }[];
}

/** Where everything goes: one column per participant, one row per step. */
interface Row {
  item: SeqItem;
  y: number;
  height: number;
  /** Reveal order; frames share the step of their first item. */
  step: number;
  /** Where the arrow sits within the row, below its label. */
  arrow: number;
  depth: number;
}

function place(model: SeqModel, column: number) {
  const x = new Map(model.actors.map((a, i) => [a.id, column * (i + 0.5)]));
  const top = HEADER + (model.boxes.length ? BOX_LABEL : 0) + 18;
  const rows: Row[] = [];
  const frames: { start: number; label: string; type: string; depth: number; elses: { y: number; label: string }[]; end: number; step: number }[] = [];
  const open: number[] = [];
  let y = top;
  let step = 0;
  for (const item of model.items) {
    if (item.kind === "message") {
      const self = item.from === item.to;
      // A label may extend a little past both ends of its arrow, so short hops do not wrap into narrow stacks.
      const span = self ? column * 1.4 : Math.abs(x.get(item.to)! - x.get(item.from)!) + column * 0.6;
      const lines = Math.max(1, Math.ceil((item.text.length * 6.8 + (item.number !== null ? 26 : 0)) / Math.max(span - 24, 96)));
      const label = lines * 17;
      // A message's label sits above its arrow; a long label pushes the arrow down instead of crossing it.
      const arrow = self ? 22 : 10 + label + 10;
      const height = self ? Math.max(70, label + 30) : arrow + 18;
      rows.push({ item, y, height, step: step++, depth: open.length, arrow });
      y += height;
    } else if (item.kind === "note") {
      const span = item.actors.length > 1 ? Math.abs(x.get(item.actors[0]!)! - x.get(item.actors[1]!)!) + column * 0.8 : column * 0.9;
      const lines = Math.max(1, Math.ceil((item.text.length * 7) / Math.max(span - 24, 80)));
      const height = 18 + lines * 17 + 14;
      rows.push({ item, y, height, step: step++, depth: open.length, arrow: 0 });
      y += height;
    } else if (item.kind === "frame") {
      frames.push({ start: y, label: item.label, type: item.type, depth: open.length, elses: [], end: y, step });
      open.push(frames.length - 1);
      y += 32;
    } else if (item.kind === "else") {
      const f = open.length ? frames[open[open.length - 1]!] : undefined;
      if (f) f.elses.push({ y: y + 4, label: item.label });
      y += 30;
    } else {
      const f = open.length ? frames[open.pop()!] : undefined;
      if (f) f.end = y + 6;
      y += 18;
    }
  }
  return { x, rows, frames, height: y + 16, top, steps: step };
}

/**
 * Draws a Mermaid sequence diagram as an animated walkthrough: participants grouped by owner, steps that
 * play in order the first time the diagram scrolls into view, and a Replay button.
 */
export function SequenceDiagram({ source }: { source: string }) {
  const [model, setModel] = useState<SeqModel | "fallback" | null>(null);
  const [width, setWidth] = useState(900);
  const [shown, setShown] = useState(reducedMotion() ? Number.POSITIVE_INFINITY : 0);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    parseDiagram<SequenceDb>(source)
      .then((db) => {
        const m = toSequence({ actors: db.getActors(), order: db.getActorKeys(), boxes: db.getBoxes(), messages: db.getMessages() });
        if (!m.actors.length) throw new Error("empty");
        if (!cancelled) setModel(m);
      })
      .catch(() => !cancelled && setModel("fallback"));
    return () => {
      cancelled = true;
    };
  }, [source]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [model]);

  const layout = useMemo(() => {
    if (!model || model === "fallback") return null;
    const column = Math.max(132, Math.min(240, (width - 16) / model.actors.length));
    return { column, ...place(model, column), total: column * model.actors.length };
  }, [model, width]);

  const play = () => {
    if (!layout) return;
    if (timer.current) window.clearInterval(timer.current);
    if (reducedMotion()) return setShown(Number.POSITIVE_INFINITY);
    setShown(0);
    timer.current = window.setInterval(() => {
      setShown((n) => {
        if (n >= layout.steps) {
          if (timer.current) window.clearInterval(timer.current);
          return n;
        }
        return n + 1;
      });
    }, STEP_MS);
  };

  // Play once, the first time the diagram is on screen.
  useEffect(() => {
    const el = box.current;
    if (!el || !layout) return;
    // A page in the background never reports scrolling: show every step rather than an empty diagram.
    if (document.visibilityState === "hidden") {
      setShown(Number.POSITIVE_INFINITY);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.7 && rect.bottom > 0) {
      play();
      return () => {
        if (timer.current) window.clearInterval(timer.current);
      };
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          play();
          io.disconnect();
        }
      },
      // Start once the top of the diagram is well on screen; a tall flow never gets to a fixed share visible.
      { threshold: 0, rootMargin: "0px 0px -30% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      if (timer.current) window.clearInterval(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout?.steps, layout?.total]);

  if (model === "fallback") return <Mermaid source={source} />;
  if (!model || !layout) return <div className="sq" ref={box} style={{ height: 220 }}><div className="fd-loading">Drawing diagram…</div></div>;

  const { x, rows, frames, column, total, height, top } = layout;
  const visible = (step: number) => step < shown;
  const boxSpans = model.boxes.map((b, i) => {
    const members = model.actors.filter((a) => a.box === i).map((a) => x.get(a.id)!);
    return { ...b, left: Math.min(...members) - column / 2 + 6, right: Math.max(...members) + column / 2 - 6 };
  });

  return (
    <div className="sq" ref={box}>
      <div className="sq-bar">
        <span>
          {Math.min(shown, layout.steps)} of {layout.steps} steps
        </span>
        <button className="sq-replay" onClick={play} aria-label="Replay the flow">
          ↻ Replay
        </button>
      </div>
      <div className="sq-scroll">
        <div className="sq-canvas" style={{ width: total, height }}>
          {boxSpans.map((b) => (
            <div key={b.label + b.left} className="sq-band" data-status={b.status ?? "none"} style={{ left: b.left, width: b.right - b.left, height: height - 8 }}>
              <span className="sq-band-label">{b.label}</span>
            </div>
          ))}

          <svg className="sq-lines" width={total} height={height}>
            <defs>
              <marker id="sq-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" className="sq-arrowhead" />
              </marker>
            </defs>
            {model.actors.map((a) => (
              <line key={a.id} className="sq-life" x1={x.get(a.id)} x2={x.get(a.id)} y1={top - 12} y2={height - 12} />
            ))}
            {frames.map((f, i) => {
              const inset = 8 + f.depth * 10;
              return (
                <g key={i} className="sq-frame" data-on={visible(f.step) || undefined}>
                  <rect x={inset} y={f.start} width={total - inset * 2} height={f.end - f.start} rx="12" />
                  {f.elses.map((e, j) => (
                    <line key={j} x1={inset} x2={total - inset} y1={e.y} y2={e.y} className="sq-else" />
                  ))}
                </g>
              );
            })}
            {rows.map((r, i) => {
              if (r.item.kind !== "message") return null;
              const m = r.item;
              const x1 = x.get(m.from)!;
              const x2 = x.get(m.to)!;
              const arrowY = r.y + r.arrow;
              const on = visible(r.step);
              const latest = r.step === shown - 1;
              const path = x1 === x2 ? `M ${x1} ${arrowY} h 44 v 22 h -40` : `M ${x1} ${arrowY} L ${x2 + (x2 > x1 ? -4 : 4)} ${arrowY}`;
              return (
                <g key={i} className="sq-msg" data-on={on || undefined} data-latest={latest || undefined}>
                  <path d={path} className={m.dashed ? "sq-line sq-dashed" : "sq-line"} markerEnd="url(#sq-arrow)" />
                  {on && latest && !reducedMotion() ? (
                    <circle r="4" className="sq-dot">
                      <animateMotion dur="0.5s" fill="freeze" path={path} />
                    </circle>
                  ) : null}
                </g>
              );
            })}
          </svg>

          {model.actors.map((a) => (
            <div key={a.id} className="sq-actor" data-status={a.status ?? "none"} data-person={a.person || undefined} style={{ left: x.get(a.id)! - column / 2 + 12, width: column - 24, top: model.boxes.length ? BOX_LABEL : 0 }}>
              {a.person ? <span className="sq-person" aria-hidden="true" /> : null}
              {a.name}
            </div>
          ))}

          {frames.map((f, i) => {
            const inset = 8 + f.depth * 10;
            return (
              <div key={i} className="sq-frame-labels" data-on={visible(f.step) || undefined}>
                <span className="sq-frame-tag" style={{ left: inset + 10, top: f.start + 8 }}>
                  <b>{f.type}</b> {f.label}
                </span>
                {f.elses.map((e, j) => (
                  <span key={j} className="sq-frame-tag" style={{ left: inset + 10, top: e.y + 6 }}>
                    <b>else</b> {e.label}
                  </span>
                ))}
              </div>
            );
          })}

          {rows.map((r, i) => {
            const on = visible(r.step);
            if (r.item.kind === "message") {
              const m = r.item;
              const x1 = x.get(m.from)!;
              const x2 = x.get(m.to)!;
              const self = x1 === x2;
              const left = self ? x1 + 52 : Math.max(0, Math.min(x1, x2) - column * 0.3);
              const w = self ? column * 1.4 : Math.abs(x2 - x1) + column * 0.6;
              return (
                <div key={i} className="sq-label" data-on={on || undefined} data-self={self || undefined} style={{ left, width: w, top: r.y + (self ? 10 : 8) }}>
                  {m.number !== null ? <span className="sq-num">{m.number}</span> : null}
                  <span>{m.text}</span>
                </div>
              );
            }
            if (r.item.kind === "note") {
              const xs = r.item.actors.map((id) => x.get(id)!);
              const left = Math.min(...xs) - (xs.length > 1 ? column * 0.4 : column * 0.45);
              const right = Math.max(...xs) + (xs.length > 1 ? column * 0.4 : column * 0.45);
              return (
                <div key={i} className="sq-note" data-on={on || undefined} style={{ left: Math.max(4, left), width: Math.min(right, total - 4) - Math.max(4, left), top: r.y + 6 }}>
                  {r.item.text}
                </div>
              );
            }
            return null;
          })}
        </div>
      </div>
    </div>
  );
}
