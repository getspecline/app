import { type KeyboardEvent, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

export interface SelectOption<V extends string> {
  value: V;
  label: ReactNode;
  /** One line under the label in the list, such as what a role can do. */
  hint?: ReactNode;
  /** What typing matches, when the label is not plain text. */
  text?: string;
}

/**
 * A button that opens a list to choose one option from, in place of a native select. Arrow keys,
 * Home and End move through the list, typing jumps to an option, Enter or a click chooses it, and
 * Escape or a click outside closes it. With `name` it also sends its value with a form.
 * The list opens upward when there is no room below.
 */
export function Select<V extends string>({ value, options, onChange, label, name, disabled, small, className, shown }: { value: V; options: ReadonlyArray<SelectOption<V>>; onChange: (value: V) => void; label: string; name?: string; disabled?: boolean; small?: boolean; className?: string; /** The button's content, in place of the chosen option's label. */ shown?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number; minWidth: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const id = useId();
  const selected = Math.max(0, options.findIndex((o) => o.value === value));

  const show = () => {
    setActive(selected);
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };
  const choose = (index: number) => {
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
    close();
  };

  // Placed against the screen, so a dialog or a scrolling box around it never clips it.
  useLayoutEffect(() => {
    if (!open || !list.current || !button.current) {
      setPlace(null);
      return;
    }
    const at = button.current.getBoundingClientRect();
    const height = list.current.offsetHeight;
    const width = Math.max(at.width, list.current.offsetWidth);
    const left = Math.max(16, Math.min(at.left, window.innerWidth - width - 16));
    const below = window.innerHeight - at.bottom;
    setPlace(below < height + 16 && at.top > below ? { left, bottom: window.innerHeight - at.top + 6, minWidth: at.width } : { left, top: at.bottom + 6, minWidth: at.width });
    list.current.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close(false);
    };
    // It stays where it was placed, so it closes when what is under it moves.
    const moved = (e: Event) => {
      if (!list.current?.contains(e.target as Node)) close(false);
    };
    const resized = () => close(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("scroll", moved, true);
    window.addEventListener("resize", resized);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("scroll", moved, true);
      window.removeEventListener("resize", resized);
    };
  }, [open]);

  // Keeps the active option in view inside the list, never scrolling the page.
  useEffect(() => {
    const box = list.current;
    const item = box?.children[active] as HTMLElement | undefined;
    if (!open || !box || !item) return;
    if (item.offsetTop < box.scrollTop) box.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = item.offsetTop + item.offsetHeight - box.clientHeight;
  }, [open, active]);

  const onListKey = (e: KeyboardEvent) => {
    const last = options.length - 1;
    const moves: Record<string, number> = { ArrowDown: Math.min(last, active + 1), ArrowUp: Math.max(0, active - 1), Home: 0, End: last };
    if (e.key in moves) {
      e.preventDefault();
      setActive(moves[e.key]!);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(active);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      close(false);
    } else if (e.key.length === 1) {
      // Typing a few letters jumps to the first option that starts with them.
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : "") + e.key.toLowerCase(), at: now };
      const match = options.findIndex((o) => (o.text ?? (typeof o.label === "string" ? o.label : o.value)).toLowerCase().startsWith(typed.current.text));
      if (match >= 0) setActive(match);
    }
  };

  return (
    <div className={["select", small ? "small" : null, className].filter(Boolean).join(" ")} ref={root}>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <button
        ref={button}
        type="button"
        className="select-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        disabled={disabled}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            show();
          }
        }}
      >
        <span className="select-value">{shown ?? options[selected]?.label}</span>
        <svg className="select-caret" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
      </button>
      {open ? (
        <ul
          ref={list}
          id={id}
          className="select-list"
          data-up={place?.bottom !== undefined || undefined}
          style={place ? { left: place.left, top: place.top, bottom: place.bottom, minWidth: place.minWidth } : { visibility: "hidden" }}
          role="listbox"
          aria-label={label}
          tabIndex={-1}
          aria-activedescendant={`${id}-${active}`}
          onKeyDown={onListKey}
          // Inside a <label> a click would also press the button again and reopen the list.
          onClick={(e) => e.preventDefault()}
        >
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-${i}`}
              role="option"
              aria-selected={o.value === value}
              data-active={i === active || undefined}
              onPointerMove={() => setActive(i)}
              onClick={() => choose(i)}
            >
              <span className="select-option">
                <b>{o.label}</b>
                {o.hint ? <small>{o.hint}</small> : null}
              </span>
              {o.value === value ? <svg className="select-check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
