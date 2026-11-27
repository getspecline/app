import "@xyflow/react/dist/style.css";
import { Controls, Handle, Position, ReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import ELK, { type ElkNode } from "elkjs/lib/elk.bundled.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mermaid, parseDiagram } from "../Mermaid";
import { type ErModel, type ErTable, toEr } from "./er";
import { edgeTypes } from "./FlowDiagram";
import type { Route } from "./layout";

const TABLE_WIDTH = 330;
const ROW = 26;
const HEAD = 42;
const STATUS_LABEL = { new: "New", changed: "Changed", separate: "Separate", unchanged: null } as const;
const elk = new ELK();

type TableData = ErTable & { order: number; vertical: boolean; dim: boolean; linked: boolean } & Record<string, unknown>;

function Table({ data }: NodeProps<Node<TableData>>) {
  const label = data.status ? STATUS_LABEL[data.status] : null;
  return (
    <div className="er-table" data-status={data.status ?? "none"} data-dim={data.dim || undefined} data-linked={data.linked || undefined}>
      <Handle type="target" position={data.vertical ? Position.Top : Position.Left} />
      <div className="er-head">
        <span className="er-name">{data.name}</span>
        {label ? <span className="fd-chip">{label}</span> : null}
      </div>
      <div className="er-rows">
        {data.columns.map((c) => (
          <div key={c.name} className="er-row" title={c.comment || undefined}>
            <span className="er-col">{c.name}</span>
            <span className="er-type">{c.type}</span>
            <span className="er-keys">
              {c.keys.map((k) => (
                <span key={k} className="er-key" data-key={k}>{k}</span>
              ))}
            </span>
          </div>
        ))}
      </div>
      <Handle type="source" position={data.vertical ? Position.Bottom : Position.Right} />
    </div>
  );
}

const nodeTypes = { table: Table };
const tableHeight = (t: ErTable) => HEAD + Math.max(1, t.columns.length) * ROW + 8;

async function place(model: ErModel) {
  const graph: ElkNode = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": model.direction,
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.layered.spacing.nodeNodeBetweenLayers": "64",
      "elk.spacing.nodeNode": "36",
      "elk.spacing.edgeNode": "20",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.padding": "[top=8,left=8,bottom=8,right=8]",
    },
    children: model.tables.map((t) => ({ id: t.id, width: TABLE_WIDTH, height: tableHeight(t) })),
    edges: model.relations.map((r) => ({ id: r.id, sources: [r.from], targets: [r.to] })),
  };
  const result = await elk.layout(graph);
  const routes: Route[] = (result.edges ?? []).flatMap((e) => {
    const s = e.sections?.[0];
    return s ? [{ id: e.id, points: [s.startPoint, ...(s.bendPoints ?? []), s.endPoint] }] : [];
  });
  return { children: result.children ?? [], routes, width: result.width ?? 0, height: result.height ?? 0 };
}

/** Draws a Mermaid data model as table cards, coloured by what the spec changes, with routed references. */
export function ErDiagram({ source }: { source: string }) {
  const [state, setState] = useState<{ nodes: Node[]; edges: Edge[]; width: number; height: number; zoom: number } | "fallback" | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const available = (box.current?.clientWidth ?? 900) - 32;
    parseDiagram<{ getEntities(): Map<string, never>; getRelationships(): never[]; getDirection(): string }>(source)
      .then(async (db) => {
        const model = toEr({ entities: db.getEntities(), relationships: db.getRelationships(), direction: db.getDirection() });
        if (!model.tables.length) throw new Error("empty");
        const placed = await place(model);
        const vertical = model.direction === "DOWN" || model.direction === "UP";
        const order = new Map([...placed.children].sort((a, b) => (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0)).map((c, i) => [c.id, i]));
        const nodes: Node[] = placed.children.map((c) => ({
          id: c.id,
          type: "table",
          position: { x: c.x ?? 0, y: c.y ?? 0 },
          data: { ...model.tables.find((t) => t.id === c.id)!, order: order.get(c.id) ?? 0, vertical, dim: false, linked: false },
          style: { width: TABLE_WIDTH },
          draggable: false,
          selectable: false,
        }));
        const edges: Edge[] = model.relations.map((r) => ({
          id: r.id,
          source: r.from,
          target: r.to,
          type: "arrow",
          data: { label: r.label, dashed: false, order: order.get(r.from) ?? 0, points: placed.routes.find((x) => x.id === r.id)?.points ?? null },
          markerEnd: { type: "arrowclosed", width: 16, height: 16 },
        }));
        const zoom = Math.max(0.8, Math.min(1, available / placed.width));
        if (!cancelled) setState({ nodes, edges, width: placed.width, height: placed.height * zoom, zoom });
      })
      .catch(() => !cancelled && setState("fallback"));
    return () => {
      cancelled = true;
    };
  }, [source]);

  const height = useMemo(() => (state && state !== "fallback" ? Math.min(Math.max(state.height + 40, 200), 900) : 240), [state]);
  const pannable = !!state && state !== "fallback" && (state.width * state.zoom > (box.current?.clientWidth ?? 0) || state.height + 40 > 900);

  // Hovering a table shows its references and their columns, and dims the rest.
  const [hovered, setHovered] = useState<string | null>(null);
  const view = useMemo(() => {
    if (!state || state === "fallback") return null;
    const linked = new Set<string>();
    if (hovered) {
      linked.add(hovered);
      for (const e of state.edges) if (e.source === hovered || e.target === hovered) linked.add(e.source).add(e.target);
    }
    return {
      nodes: state.nodes.map((n) => ({ ...n, data: { ...n.data, dim: !!hovered && !linked.has(n.id), linked: !!hovered && linked.has(n.id) } })),
      edges: state.edges.map((e) => {
        const active = !!hovered && (e.source === hovered || e.target === hovered);
        return { ...e, data: { ...e.data, active, dim: !!hovered && !active } };
      }),
    };
  }, [state, hovered]);
  const onEnter = useCallback((_: unknown, node: Node) => setHovered(node.id), []);
  const onLeave = useCallback(() => setHovered(null), []);

  if (state === "fallback") return <Mermaid source={source} />;
  return (
    <div className="fd" ref={box} style={{ height }} data-pannable={pannable || undefined}>
      {pannable ? <span className="fd-hint">Drag to explore · full screen ⤢</span> : null}
      {state ? (
        <ReactFlow
          nodes={view!.nodes}
          edges={view!.edges}
          onNodeMouseEnter={onEnter}
          onNodeMouseLeave={onLeave}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          {...(pannable ? { defaultViewport: { x: 16, y: 16, zoom: state.zoom } } : { fitView: true, fitViewOptions: { padding: 0.04, maxZoom: 1 } })}
          minZoom={0.2}
          maxZoom={2}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          zoomOnScroll={false}
          panOnScroll={false}
          preventScrolling={false}
          proOptions={{ hideAttribution: true }}
        >
          <Controls showInteractive={false} position="top-right" orientation="horizontal">
            <button
              className="react-flow__controls-button fd-full"
              title="Full screen"
              aria-label="Full screen"
              onClick={() => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen())}
            >
              ⤢
            </button>
          </Controls>
        </ReactFlow>
      ) : (
        <div className="fd-loading">Drawing diagram…</div>
      )}
    </div>
  );
}
