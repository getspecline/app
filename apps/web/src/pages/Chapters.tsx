import { useLayoutEffect, useRef } from "react";
import "./knowledge.css";

export const numberFor = (n: number) => String(n + 1).padStart(2, "0");

interface Navigation {
  blocks: readonly { id: string; title: string }[];
  active: number;
  jump: (index: number) => void;
  pending?: boolean;
}

export function Chapters({ blocks, active, jump, pending, revision, label }: Navigation & { revision: number; label: string }) {
  return (
    <div className="k-chapters" inert={pending}>
      <strong>{label}</strong>
      <ChapterHighlight key={blocks.map(b => b.id).join("/")} active={active} revision={revision} />
      {blocks.map((b, i) => (
        <button key={b.id} aria-current={active === i ? "location" : undefined} onClick={() => jump(i)}>
          <small>{numberFor(i)}</small>
          {b.title}
        </button>
      ))}
    </div>
  );
}

export function ChapterJump({ blocks, active, jump, pending }: Navigation) {
  return (
    <select disabled={pending} className="k-jump" aria-label="Jump to chapter" value={active} onChange={(e) => jump(Number(e.target.value))}>
      {blocks.map((b, i) => (
        <option key={b.id} value={i}>
          {numberFor(i)} {b.title}
        </option>
      ))}
    </select>
  );
}

// Keep the highlight aligned when a chapter title wraps or the sidebar resizes.
function ChapterHighlight({ active, revision }: { active: number; revision: number }) {
  const marker = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const pill = marker.current;
    const group = pill?.parentElement;
    const selected = group?.querySelector<HTMLElement>("button[aria-current]");
    if (!pill || !group || !selected) return;
    const measure = () => {
      pill.style.transform = "translateY(" + selected.offsetTop + "px)";
      pill.style.height = selected.offsetHeight + "px";
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const button of group.querySelectorAll("button")) observer.observe(button);
    return () => observer.disconnect();
  }, [active, revision]);
  return <span aria-hidden="true" className="k-highlight" ref={marker} />;
}
