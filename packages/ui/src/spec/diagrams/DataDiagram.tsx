import { useState } from "react";
import { Edges } from "./Edges";
import { layoutData } from "./elk";
import { type ErModel, type MermaidEntity, type MermaidRelationship, toEr } from "./er";
import { parseDiagram } from "./mermaid";
import { CHIP, Fit, Frame, Legend, hoverState, tint, useDiagram } from "./shared";

interface ErDb {
  getEntities(): Map<string, MermaidEntity>;
  getRelationships(): MermaidRelationship[];
}

/** Tables as cards with a tinted header by status; hovering a table lights up what it references. */
export function DataDiagram({ source }: { source: string }) {
  const [hovered, setHovered] = useState<string | null>(null);
  const { ref, data, error } = useDiagram(source, async (available) => {
    const db = await parseDiagram<ErDb>(source);
    const model: ErModel = toEr({ entities: db.getEntities(), relationships: db.getRelationships() });
    return { layout: await layoutData(model), available };
  });
  if (!data) return <Frame frameRef={ref} error={error} source={source} label="Data diagram" />;
  const { layout, available } = data;
  const state = hoverState(hovered, layout.edges);
  return (
    <Frame frameRef={ref} source={source} label="Data diagram">
      <Legend hint="hover a table to see what it references" />
      <Fit width={layout.width} height={layout.height} available={available}>
        <div className="elk" style={{ width: layout.width, height: layout.height }}>
          <Edges edges={layout.edges} width={layout.width} height={layout.height} state={state.edge} />
          {layout.tables.map(({ id, x, y, width, height, table }) => (
            <div
              key={id}
              className={["tbl", state.box(id)].join(" ")}
              data-st={tint(table.status)}
              style={{ left: x, top: y, width, height }}
              onMouseEnter={() => setHovered(id)}
              onMouseLeave={() => setHovered(null)}
            >
              <header>
                <b>{table.name}</b>
                {CHIP[tint(table.status)] ? <span className="chip">{CHIP[tint(table.status)]}</span> : null}
              </header>
              <ul>
                {table.columns.map((c, i) => (
                  <li key={`${c.name}-${i}`}>
                    <span>
                      {c.name}
                      {c.keys.map((k) => <span key={k} className="k">{k}</span>)}
                      {c.comment ? <span className="c">{c.comment}</span> : null}
                    </span>
                    <span>{c.type}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Fit>
    </Frame>
  );
}
