import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import type { Status } from "./model";

export type Tint = Exclude<Status, null> | "none";
export const tint = (status: Status): Tint => status ?? "none";
export const KEYS: [Tint, string][] = [["new", "new in this spec"], ["changed", "changed"], ["separate", "owned elsewhere"], ["unchanged", "unchanged"]];
export const CHIP: Partial<Record<Tint, string>> = { new: "New", changed: "Changed", separate: "Separate" };

export function Legend({ used, hint }: { used?: Tint[]; hint?: string }) {
  const keys = used ? KEYS.filter(([s]) => used.includes(s)) : KEYS;
  if (!keys.length && !hint) return null;
  return (
    <div className="dg-legend">
      {keys.map(([s, label]) => (
        <span key={s} data-st={s}><i />{label}</span>
      ))}
      {hint ? <span className="dg-hint">{hint}</span> : null}
    </div>
  );
}

/**
 * Parses and lays out a diagram once the frame is on the page, so the layout can fit its width.
 * Shows "Drawing diagram…" until then, and the error with the source if the definition is wrong.
 */
export function useDiagram<T>(source: string, build: (width: number) => Promise<T>) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    let cancelled = false;
    const width = Math.max((ref.current?.clientWidth ?? 900) - 44, 320);
    build(width)
      .then((data) => !cancelled && setState({ data }))
      .catch((e: unknown) => !cancelled && setState({ error: e instanceof Error ? e.message : String(e) }));
    return () => {
      cancelled = true;
    };
    // build is recreated on every render; the source decides when to draw again.
  }, [source]);
  return { ref, ...state };
}

export function Frame({ frameRef, error, source, children, label }: { frameRef: RefObject<HTMLDivElement | null>; error?: string; source: string; children?: ReactNode; label: string }) {
  return (
    <div className="dg" ref={frameRef} role="img" aria-label={label}>
      {error ? (
        <div className="dg-error">
          <p>This diagram has an error: {error.split("\n")[0]}</p>
          <pre>{source}</pre>
        </div>
      ) : (children ?? <div className="dg-loading">Drawing diagram…</div>)}
    </div>
  );
}

/** Which boxes and arrows light up while one box is hovered: it, its arrows, and the boxes at their other ends. */
export function hoverState(hovered: string | null, edges: ReadonlyArray<{ from: string; to: string }>, up: (id: string) => string[] = () => []) {
  if (!hovered) return { edge: () => "", box: () => "" };
  // An arrow may end on a group; it then belongs to every box inside that group.
  const touches = (end: string, id: string) => end === id || up(id).includes(end);
  const linked = new Set([hovered]);
  const on = edges.map((e) => {
    const lit = touches(e.from, hovered) || touches(e.to, hovered);
    if (lit) linked.add(e.from).add(e.to);
    return lit;
  });
  return {
    edge: (i: number) => (on[i] ? "on" : "dim"),
    box: (id: string) => (id === hovered ? "on" : linked.has(id) || up(id).some((g) => linked.has(g)) ? "" : "dim"),
  };
}

/** Scales a wide layout down a little to fit, rather than scrolling, when it is close to fitting. */
export function Fit({ width, height, available, children }: { width: number; height: number; available: number; children: ReactNode }) {
  const scale = Math.min(1, available / width);
  if (scale >= 0.78 && scale < 1) {
    return (
      <div className="elk-sizer" style={{ width: width * scale, height: height * scale }}>
        <div style={{ transform: `scale(${scale})`, transformOrigin: "top left", width, height }}>{children}</div>
      </div>
    );
  }
  return <>{children}</>;
}
