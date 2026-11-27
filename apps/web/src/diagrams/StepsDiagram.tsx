import { DIAGRAM_SIZES } from "@specline/contract";
import { useEffect, useRef, useState } from "react";
import { parseFlowchart } from "../Mermaid";
import { FlowDiagram } from "./FlowDiagram";
import { type FlowModel, type FlowNode, toModel } from "./model";

const SIZE = DIAGRAM_SIZES.steps;
const STATUS_LABEL = { new: "New", changed: "Changed", separate: "Separate", unchanged: null } as const;

/** The boxes in order when the flowchart is one straight line, or null when it branches. */
export function chain(model: FlowModel): FlowNode[] | null {
  if (model.groups.length) return null;
  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, number>();
  for (const e of model.edges) {
    outgoing.set(e.source, [...(outgoing.get(e.source) ?? []), e.target]);
    incoming.set(e.target, (incoming.get(e.target) ?? 0) + 1);
  }
  if ([...outgoing.values()].some((t) => t.length > 1) || [...incoming.values()].some((n) => n > 1)) return null;
  const starts = model.nodes.filter((n) => !incoming.has(n.id));
  if (starts.length !== 1) return null;
  const ordered: FlowNode[] = [];
  let current: string | undefined = starts[0]!.id;
  while (current && ordered.length <= model.nodes.length) {
    const node = model.nodes.find((n) => n.id === current);
    if (!node) return null;
    ordered.push(node);
    current = outgoing.get(current)?.[0];
  }
  return ordered.length === model.nodes.length ? ordered : null;
}

/**
 * The steps template: a short linear process as equal-sized cards in a row, joined by connectors.
 * A flowchart that branches is drawn with the system template instead.
 */
export function StepsDiagram({ source }: { source: string }) {
  const [steps, setSteps] = useState<FlowNode[] | "system" | null>(null);
  const [width, setWidth] = useState(900);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    parseFlowchart(source)
      .then((parsed) => {
        const ordered = chain(toModel(parsed));
        if (!cancelled) setSteps(ordered ?? "system");
      })
      .catch(() => !cancelled && setSteps("system"));
    return () => {
      cancelled = true;
    };
  }, [source]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth - 48);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [steps]);

  if (steps === "system") return <FlowDiagram source={source} />;
  if (!steps) return <div className="steps-diagram" ref={box} style={{ height: SIZE.height + 48 }} />;

  // Equal cards: as wide as the row allows, between the minimum and the template width; wrap if needed.
  const perRow = Math.max(1, Math.min(steps.length, Math.floor((width + SIZE.gap) / (SIZE.minWidth + SIZE.gap))));
  const cardWidth = Math.min(SIZE.width * 1.25, Math.max(SIZE.minWidth, (width - (perRow - 1) * SIZE.gap) / perRow));
  const rows: FlowNode[][] = [];
  for (let i = 0; i < steps.length; i += perRow) rows.push(steps.slice(i, i + perRow));

  return (
    <div className="steps-diagram" ref={box}>
      {rows.map((row, r) => (
        <div key={r} className="steps-row">
          {row.map((step, i) => {
            const index = r * perRow + i;
            const label = step.status ? STATUS_LABEL[step.status] : null;
            return (
              <div key={step.id} className="steps-item">
                {i > 0 ? (
                  <span className="steps-link" style={{ width: SIZE.gap, animationDelay: `${index * 120}ms` }}>
                    <span className="steps-dot" style={{ animationDelay: `${index * 120 + 400}ms` }} />
                  </span>
                ) : null}
                <div
                  className="steps-card"
                  data-status={step.status ?? "none"}
                  style={{ width: cardWidth, height: SIZE.height, animationDelay: `${index * 120}ms` }}
                  title={[step.title, step.detail].filter(Boolean).join(": ")}
                >
                  <div className="steps-top">
                    <span className="fd-step">{step.step ?? index + 1}</span>
                    {label ? <span className="fd-chip">{label}</span> : null}
                  </div>
                  <div className="steps-title">{step.title}</div>
                  {step.detail ? <div className="steps-detail">{step.detail}</div> : null}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
