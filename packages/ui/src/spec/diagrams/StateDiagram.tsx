import { useState } from "react";
import { Edges } from "./Edges";
import { layoutState } from "./elk";
import { parseDiagram } from "./mermaid";
import { Fit, Frame, KEYS, Legend, hoverState, tint, useDiagram } from "./shared";
import { type MermaidStateEdge, type MermaidStateNode, toStates } from "./state";

interface StateDb {
  getData(): { nodes: MermaidStateNode[]; edges: MermaidStateEdge[] };
}

/**
 * Statuses and transitions: states as tinted boxes, start and end as dots, composite states as soft areas,
 * every transition labelled. Hovering a state lights up its transitions and the states at their other ends.
 */
export function StateDiagram({ source }: { source: string }) {
  const [hovered, setHovered] = useState<string | null>(null);
  const { ref, data, error } = useDiagram(source, async (available) => {
    const model = toStates((await parseDiagram<StateDb>(source)).getData());
    const layout = await layoutState(model, available);
    const parent = new Map<string, string | null>([...model.nodes.map((n) => [n.id, n.parent] as const), ...model.groups.map((g) => [g.id, g.parent] as const)]);
    return { layout, parent, available };
  });
  if (!data) return <Frame frameRef={ref} error={error} source={source} label="State diagram" />;

  const { layout, parent, available } = data;
  const up = (id: string) => {
    const out: string[] = [];
    for (let p = parent.get(id); p; p = parent.get(p)) out.push(p);
    return out;
  };
  const state = hoverState(hovered, layout.edges, up);
  const states = layout.boxes.filter((b) => b.node.kind === "state");
  const used = KEYS.map(([s]) => s).filter((s) => states.some((b) => tint(b.node.status) === s));
  return (
    <Frame frameRef={ref} source={source} label="State diagram">
      <Legend used={used} hint="hover a state to follow its transitions" />
      <Fit width={layout.width} height={layout.height} available={available}>
        <div className="elk" style={{ width: layout.width, height: layout.height }}>
          <Edges edges={layout.edges} width={layout.width} height={layout.height} state={state.edge} labelsAlways />
          {layout.areas.map((a) => (
            <div key={a.id} className="area" style={{ left: a.x, top: a.y, width: a.width, height: a.height }}>
              {a.title ? <span>{a.title}</span> : null}
            </div>
          ))}
          {layout.boxes.map((b) => {
            const { node } = b;
            const hover = { onMouseEnter: () => setHovered(b.id), onMouseLeave: () => setHovered(null) };
            const at = { left: b.x, top: b.y, width: b.width, height: b.height };
            if (node.kind === "state") {
              return (
                <div key={b.id} className={["box", state.box(b.id)].join(" ")} data-st={tint(node.status)} style={at} {...hover}>
                  <b>{node.title}</b>
                  {node.detail ? <small>{node.detail}</small> : null}
                </div>
              );
            }
            if (node.kind === "note") {
              return (
                <div key={b.id} className={["note", state.box(b.id)].join(" ")} style={at}>
                  {node.title}
                </div>
              );
            }
            return <div key={b.id} className={["mark", node.kind, state.box(b.id)].join(" ")} style={at} aria-hidden="true" />;
          })}
        </div>
      </Fit>
    </Frame>
  );
}
