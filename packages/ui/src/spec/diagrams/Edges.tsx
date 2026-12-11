import { arrowHead, midOf, roundPath } from "./geometry";
import type { Routed } from "./elk";

/** Arrows under the boxes, and their labels: shown on hover, or always for a concept diagram. */
export function Edges({ edges, width, height, state, labelsAlways = false }: { edges: Routed[]; width: number; height: number; state: (i: number) => string; labelsAlways?: boolean }) {
  return (
    <>
      <svg className="edges" width={width} height={height} aria-hidden="true">
        {edges.map((e, i) => (
          <g key={e.id}>
            <path className={["edge", e.dashed ? "dashed" : "", state(i)].join(" ")} d={roundPath(e.points)} />
            {e.head === false ? null : <path className={["head", state(i)].join(" ")} d={arrowHead(e.points)} />}
          </g>
        ))}
      </svg>
      {edges.map((e, i) => {
        if (!e.label) return null;
        const mid = e.labelAt ?? midOf(e.points);
        return (
          <span key={e.id} className={["lbl", labelsAlways ? "show" : "", state(i)].join(" ")} style={{ left: mid.x, top: mid.y }}>
            {e.label}
          </span>
        );
      })}
    </>
  );
}
