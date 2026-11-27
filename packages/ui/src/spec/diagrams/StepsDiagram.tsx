import { parseFlowchart } from "./flow";
import type { FlowNode } from "./model";
import { CHIP, Frame, Legend, KEYS, tint, useDiagram } from "./shared";

/** Steps follow the arrows from the step nothing points at. */
function inOrder(nodes: FlowNode[], edges: { source: string; target: string }[]): FlowNode[] {
  const next = new Map(edges.map((e) => [e.source, e.target]));
  const start = nodes.find((n) => !edges.some((e) => e.target === n.id)) ?? nodes[0];
  const order: FlowNode[] = [];
  for (let id = start?.id; id && order.length < nodes.length; id = next.get(id)) {
    const node = nodes.find((n) => n.id === id);
    if (!node || order.includes(node)) break;
    order.push(node);
  }
  return order.length === nodes.length ? order : nodes;
}

/** A short process: one row of equal cards, numbered, tinted by what the spec does to each step. */
export function StepsDiagram({ source }: { source: string }) {
  const { ref, data, error } = useDiagram(source, async () => {
    const model = await parseFlowchart(source);
    return inOrder(model.nodes, model.edges);
  });
  const used = data ? KEYS.map(([s]) => s).filter((s) => data.some((n) => tint(n.status) === s)) : [];
  return (
    <Frame frameRef={ref} error={error} source={source} label="Steps diagram">
      {data ? (
        <>
          <Legend used={used} />
          <div className="steps" style={{ gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))` }}>
            {data.map((n, i) => (
              <div key={n.id} className="step" data-st={tint(n.status)}>
                <div className="top-row">
                  <span className="num">{n.step ?? i + 1}</span>
                  {CHIP[tint(n.status)] ? <span className="chip">{CHIP[tint(n.status)]}</span> : null}
                </div>
                <h4>{n.title}</h4>
                {n.detail ? <p>{n.detail}</p> : null}
              </div>
            ))}
          </div>
        </>
      ) : undefined}
    </Frame>
  );
}
