import { type ReactNode, useEffect, useId, useRef, useState } from "react";

/**
 * A button that opens a popup menu. Closes on Escape (focus returns to the button), on a click
 * outside and after choosing an item, except an item with `aria-expanded`, which shows more items
 * in place. Arrow keys move between items.
 */
export function Menu({ button, label, children, header, className }: { button: ReactNode; label: string; children: ReactNode; header?: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  // Stays on screen while it plays its closing animation.
  const [leaving, setLeaving] = useState(false);
  const show = (next: boolean) => {
    if (!next && open) {
      setLeaving(true);
      // As long as the closing animation (in app.css), and still when motion is reduced and none plays.
      setTimeout(() => setLeaving(false), 120);
    }
    setOpen(next);
  };
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const items = () => [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];

  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) show(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  return (
    <div
      className={className ? `menu ${className}` : "menu"}
      ref={root}
      onKeyDown={(e) => {
        if (!open) return;
        if (e.key === "Escape") {
          show(false);
          trigger.current?.focus();
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const all = items();
          const at = all.indexOf(document.activeElement as HTMLElement);
          all[(at + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
        } else if (e.key === "Tab") {
          show(false);
        }
      }}
      onClick={(e) => {
        const item = (e.target as HTMLElement).closest('[role="menuitem"]');
        // An item that expands more items in place keeps the menu open.
        if (!item || item.hasAttribute("aria-expanded")) return;
        show(false);
        // So a dialog the item opens gives focus back here when it closes. A link that navigates away is unaffected.
        trigger.current?.focus();
      }}
    >
      <button ref={trigger} type="button" className="menu-button" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={label} onClick={() => show(!open)}>
        {button}
      </button>
      {open || leaving ? (
        <div
          className="menu-list"
          id={id}
          role="menu"
          aria-label={label}
          data-leaving={open ? undefined : ""}
        >
          {header ? <div className="menu-who" role="presentation">{header}</div> : null}
          {children}
        </div>
      ) : null}
    </div>
  );
}
