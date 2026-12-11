import { type KeyboardEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react";

export interface TabItem {
  key: string;
  label: ReactNode;
  /** A small count after the label, such as open questions. */
  count?: number;
  countTitle?: string;
  /** Set as `data-mark` on the tab, for marks such as planned or removed. */
  mark?: string;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * A row of pill tabs. Arrow keys move between them; the selected tab is the only one in the tab order.
 * "pill" is the dark selected pill of the section tabs, "soft" the lighter one inside viewers.
 * In "pill" the dark pill is one element that slides to the selected tab, measured, so it never stretches.
 */
export function Tabs({ items, selected, onSelect, label, variant = "pill", className }: { items: ReadonlyArray<TabItem>; selected: string; onSelect: (key: string) => void; label: string; variant?: "pill" | "soft"; className?: string }) {
  const list = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<Box | null>(null);
  const keys = items.map((i) => i.key).join("\n");

  // Follows the selected tab, and any tab that changes size: a count appears, the font loads, the row wraps.
  useLayoutEffect(() => {
    const row = list.current;
    // The soft tabs each have a background of their own, which would hide a pill passing under them.
    if (!row || variant !== "pill") return;
    const measure = () => {
      const tab = row.querySelector<HTMLElement>('[aria-selected="true"]');
      const next = tab ? { x: tab.offsetLeft, y: tab.offsetTop, w: tab.offsetWidth, h: tab.offsetHeight } : null;
      setPill((was) => (was && next && was.x === next.x && was.y === next.y && was.w === next.w && was.h === next.h ? was : next));
    };
    measure();
    const resized = new ResizeObserver(measure);
    for (const tab of row.children) resized.observe(tab);
    return () => resized.disconnect();
  }, [selected, keys, variant]);

  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const at = items.findIndex((i) => i.key === selected);
    const next = items[(at + step + items.length) % items.length]!;
    onSelect(next.key);
    list.current?.querySelector<HTMLButtonElement>(`[data-key="${CSS.escape(next.key)}"]`)?.focus();
  };
  return (
    <div ref={list} className={["tabs", className].filter(Boolean).join(" ")} data-variant={variant} data-pill={pill ? "" : undefined} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {/* A new set of tabs (another part of a spec) gets a new pill, which starts in place instead of sliding over. */}
      {pill ? <span key={keys} className="tabs-pill" aria-hidden="true" style={{ transform: `translate(${pill.x}px, ${pill.y}px)`, width: pill.w, height: pill.h }} /> : null}
      {items.map((item) => (
        <button key={item.key} type="button" role="tab" data-key={item.key} data-mark={item.mark} aria-selected={item.key === selected} tabIndex={item.key === selected ? 0 : -1} onClick={() => onSelect(item.key)}>
          {item.label}
          {item.count ? <span className="n" title={item.countTitle}>{item.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
