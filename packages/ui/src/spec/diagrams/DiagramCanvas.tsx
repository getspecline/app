import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

interface Props {
  label: string;
  children: ReactNode;
  legend: ReactNode;
}

interface View { x: number; y: number; scale: number }

function Viewport({ label, legend, children, expanded, toggle }: Props & { expanded: boolean; toggle: () => void }) {
  const plane = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 1 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const fit = (initial = false) => {
    const el = box.current!;
    const width = plane.current!.offsetWidth;
    const height = plane.current!.offsetHeight;
    if (!width || !height || el.clientWidth <= 28 || el.clientHeight <= 28) return;
    const fitted = Math.min(expanded ? 1.5 : 1, (el.clientWidth - 28) / width, (el.clientHeight - 28) / height);
    // Keep labels readable when opening a large diagram on a phone.
    const scale = expanded && initial && fitted < .75 ? 1 : fitted;
    setView({ x: (el.clientWidth - width * scale) / 2, y: (el.clientHeight - height * scale) / 2, scale });
  };
  const zoom = (factor: number, x = box.current!.clientWidth / 2, y = box.current!.clientHeight / 2) => {
    setView(v => {
      const scale = Math.min(3, Math.max(Math.min(.15, v.scale), v.scale * factor));
      return { x: x - (x - v.x) * scale / v.scale, y: y - (y - v.y) * scale / v.scale, scale };
    });
  };
  const pan = (dx: number, dy: number) => setView(v => ({ ...v, x: v.x + dx, y: v.y + dy }));

  useLayoutEffect(() => {
    const el = box.current!;
    if (expanded) el.focus({ preventScroll: true });
    const content = plane.current!;
    let lastSize = "";
    let frame = 0;
    const measure = () => {
      // The inline copy is empty while its SVG is in the dialog. Preserve its view.
      if (!content.offsetWidth || !content.offsetHeight) return;
      if (!expanded) {
        const scale = Math.min(1, (el.clientWidth - 28) / content.offsetWidth);
        el.style.setProperty("--diagram-height", Math.ceil(content.offsetHeight * scale + 36) + "px");
      }
      const size = [el.clientWidth, el.clientHeight, content.offsetWidth, content.offsetHeight].join("/");
      if (size === lastSize) return;
      lastSize = size;
      fit(true);
    };
    measure();
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    observer.observe(el);
    observer.observe(content);
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const bounds = el.getBoundingClientRect();
      zoom(Math.exp(-event.deltaY * .01), event.clientX - bounds.left, event.clientY - bounds.top);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      el.removeEventListener("wheel", wheel);
    };
  }, [expanded]);

  return (
    <div className="diagram-canvas">
      <div className="diagram-bar">
        <strong>{label}</strong>
        <button type="button" aria-label="Zoom out" onClick={() => zoom(.8)}>−</button>
        <button type="button" aria-label="Actual size" title="Actual size" onClick={() => zoom(1 / view.scale)}>{Math.round(view.scale * 100)}%</button>
        <button type="button" aria-label="Zoom in" onClick={() => zoom(1.25)}>+</button>
        <button type="button" onClick={() => fit()} aria-label={`Fit ${label.toLowerCase()}`}>Fit</button>
        <button type="button" onClick={toggle} aria-label={expanded ? "Exit full screen" : "Full screen"} title={expanded ? "Exit full screen" : "Full screen"}>
          <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
            <path d={expanded ? "M3 7h4V3m6 0v4h4M3 13h4v4m6 0v-4h4" : "M3 7V3h4m6 0h4v4M3 13v4h4m6 0h4v-4"} />
          </svg>
        </button>
      </div>
      <div ref={box} className="diagram-viewport" tabIndex={0} role="group" aria-label={`${label}. Drag or use arrow keys to pan. Use plus and minus to zoom, zero to fit.`}
        onKeyDown={e => {
          switch (e.key) {
            case "+": case "=": zoom(1.25); break;
            case "-": zoom(.8); break;
            case "0": fit(); break;
            case "ArrowUp": pan(0, 40); break;
            case "ArrowDown": pan(0, -40); break;
            case "ArrowLeft": pan(40, 0); break;
            case "ArrowRight": pan(-40, 0); break;
            default: return;
          }
          e.preventDefault();
        }}
        onPointerDown={e => {
          if (e.button !== 0 || pointers.current.size >= 2) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onPointerMove={e => {
          const last = pointers.current.get(e.pointerId);
          if (!last) return;
          const other = [...pointers.current.values()].find(point => point !== last);
          if (other) {
            const before = Math.hypot(last.x - other.x, last.y - other.y);
            const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
            const bounds = e.currentTarget.getBoundingClientRect();
            if (before && after) zoom(after / before, other.x - bounds.left, other.y - bounds.top);
          } else {
            pan(e.clientX - last.x, e.clientY - last.y);
          }
          last.x = e.clientX;
          last.y = e.clientY;
        }}
        onLostPointerCapture={e => pointers.current.delete(e.pointerId)}
      >
        <div ref={plane} className="diagram-plane" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
          {children}
        </div>
      </div>
      {legend}
    </div>
  );
}

export function DiagramCanvas(props: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="dg diagram-frame" data-comment-skip="">
      {/* Render the diagram once so SVG markers and Mermaid IDs stay unique. */}
      <Viewport {...props} expanded={false} toggle={() => {
        setExpanded(true);
        modal.current!.showModal();
      }}>{expanded ? null : props.children}</Viewport>
      <dialog className="diagram-modal" aria-label={props.label} ref={modal} onClose={() => setExpanded(false)}>
        {expanded && <Viewport {...props} expanded toggle={() => modal.current!.close()} />}
      </dialog>
    </div>
  );
}
