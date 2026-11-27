import { type KeyboardEvent, type ReactNode, useRef } from "react";

export interface TabItem {
  key: string;
  label: ReactNode;
  /** A small count after the label, such as open questions. */
  count?: number;
  countTitle?: string;
}

/**
 * A row of pill tabs. Arrow keys move between them; the selected tab is the only one in the tab order.
 * "pill" is the dark selected pill of the section tabs, "soft" the lighter one inside viewers.
 */
export function Tabs({ items, selected, onSelect, label, variant = "pill", className }: { items: ReadonlyArray<TabItem>; selected: string; onSelect: (key: string) => void; label: string; variant?: "pill" | "soft"; className?: string }) {
  const list = useRef<HTMLDivElement>(null);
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
    <div ref={list} className={["tabs", className].filter(Boolean).join(" ")} data-variant={variant} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {items.map((item) => (
        <button key={item.key} type="button" role="tab" data-key={item.key} aria-selected={item.key === selected} tabIndex={item.key === selected ? 0 : -1} onClick={() => onSelect(item.key)}>
          {item.label}
          {item.count ? <span className="n" title={item.countTitle}>{item.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
