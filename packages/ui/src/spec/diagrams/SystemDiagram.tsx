import { DiagramCanvas } from "./DiagramCanvas";
import { useState } from "react";
import { Edges } from "./Edges";
import { type Layout, layoutSystem } from "./elk";
import { parseFlowchart } from "./flow";
import { Frame, KEYS, Legend, hoverState, tint, useDiagram } from "./shared";

/**
 * Architecture, or a concept diagram (`%% labels: always`): groups as soft areas, components as tinted
 * boxes. Hovering a box lights up its arrows and the boxes at their other ends.
 */
export function SystemDiagram({ source }: { source: string }) {
  const labelsAlways = /%%\s*labels\s*:\s*always/.test(source);
  const [hovered, setHovered] = useState<string | null>(null);
  const { ref, data, error } = useDiagram(source, async (available) => {
    const model = await parseFlowchart(source);
    const layout: Layout = await layoutSystem(model, available, labelsAlways);
    const parent = new Map<string, string | null>([...model.nodes.map((n) => [n.id, n.parent] as const), ...model.groups.map((g) => [g.id, g.parent] as const)]);
    return { layout, parent };
  });
  if (!data) return <Frame frameRef={ref} error={error} source={source} label="System diagram" />;

  const { layout, parent } = data;
  const up = (id: string) => {
    const out: string[] = [];
    for (let p = parent.get(id); p; p = parent.get(p)) out.push(p);
    return out;
  };
  const state = hoverState(hovered, layout.edges, up);
  const used = KEYS.map(([s]) => s).filter((s) => layout.boxes.some((b) => tint(b.node.status) === s));
  return (
    <DiagramCanvas label={labelsAlways ? "Concept" : "System"} legend={<Legend used={used} hint="hover a box to follow its calls" />}>
      <div className="elk" style={{ width: layout.width, height: layout.height }}>
        <Edges edges={layout.edges} width={layout.width} height={layout.height} state={state.edge} labelsAlways={labelsAlways} />
        {layout.areas.map((a) => (
          <div key={a.id} className="area" style={{ left: a.x, top: a.y, width: a.width, height: a.height }}>
            <span>{a.title}</span>
          </div>
        ))}
        {layout.boxes.map((b) => (
          <div
            key={b.id}
            className={["box", b.node.shape === "database" ? "db" : "", state.box(b.id)].join(" ")}
            data-st={tint(b.node.status)}
            style={{ left: b.x, top: b.y, width: b.width, height: b.height }}
            onMouseEnter={() => setHovered(b.id)}
            onMouseLeave={() => setHovered(null)}
          >
            <b>{b.node.title}</b>
            {b.node.detail ? <small>{b.node.detail}</small> : null}
          </div>
        ))}
      </div>
    </DiagramCanvas>
  );
}
