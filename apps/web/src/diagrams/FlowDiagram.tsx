import "@xyflow/react/dist/style.css";
import {
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  getSmoothStepPath,
  Handle,
  Position,
  ReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mermaid, parseFlowchart } from "../Mermaid";
import { CARD_HEIGHT, layout, type Placed, type Route } from "./layout";
import { type FlowModel, type FlowNode, toModel } from "./model";

const STATUS_LABEL = { new: "New", changed: "Changed", separate: "Separate", unchanged: null } as const;
export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type CardData = FlowNode & { order: number; horizontal: boolean; dim: boolean } & Record<string, unknown>;
type GroupData = { title: string } & Record<string, unknown>;
type ArrowData = { label: string | null; dashed: boolean; order: number; points: Route["points"] | null; active?: boolean; dim?: boolean } & Record<string, unknown>;

function Card({ data }: NodeProps<Node<CardData>>) {
  const label = data.status ? STATUS_LABEL[data.status] : null;
  const [sourceAt, targetAt] = data.horizontal ? [Position.Right, Position.Left] : [Position.Bottom, Position.Top];
  return (
    <div
      className="fd-card"
      data-status={data.status ?? "none"}
      data-shape={data.shape}
      data-dim={data.dim || undefined}
      style={{ animationDelay: `${data.order * 70}ms`, height: CARD_HEIGHT }}
      title={[data.title, data.detail].filter(Boolean).join(" · ")}
    >
      <Handle type="target" position={targetAt} />
      <div className="fd-card-head">
        {data.step ? <span className="fd-step">{data.step}</span> : null}
        <span className="fd-title">{data.title}</span>
        {label ? <span className="fd-chip">{label}</span> : null}
      </div>
      {data.detail ? <div className="fd-detail">{data.detail}</div> : null}
      <Handle type="source" position={sourceAt} />
    </div>
  );
}

function Group({ data }: NodeProps<Node<GroupData>>) {
  return (
    <div className="fd-group">
      <span className="fd-group-title">{data.title}</span>
    </div>
  );
}

/** An orthogonal path through ELK's points, with rounded corners, and where to put its label. */
function routedPath(points: Route["points"]): [string, number, number] {
  const radius = 10;
  let d = `M ${points[0]!.x} ${points[0]!.y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]!];
    const r1 = Math.min(radius, Math.hypot(b.x - a.x, b.y - a.y) / 2, Math.hypot(c.x - b.x, c.y - b.y) / 2);
    const into = { x: b.x - Math.sign(b.x - a.x) * r1, y: b.y - Math.sign(b.y - a.y) * r1 };
    const out = { x: b.x + Math.sign(c.x - b.x) * r1, y: b.y + Math.sign(c.y - b.y) * r1 };
    d += ` L ${into.x} ${into.y} Q ${b.x} ${b.y} ${out.x} ${out.y}`;
  }
  const last = points[points.length - 1]!;
  d += ` L ${last.x} ${last.y}`;
  // Label on the middle of the longest segment.
  let best = 0;
  let at = { x: points[0]!.x, y: points[0]!.y };
  for (let i = 1; i < points.length; i++) {
    const length = Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
    if (length > best) {
      best = length;
      at = { x: (points[i]!.x + points[i - 1]!.x) / 2, y: (points[i]!.y + points[i - 1]!.y) / 2 };
    }
  }
  return [d, at.x, at.y];
}

export function Arrow({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, markerEnd }: EdgeProps<Edge<ArrowData>>) {
  const [path, labelX, labelY] = data?.points
    ? routedPath(data.points)
    : getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 12, offset: 18 });
  const delay = `${(data?.order ?? 0) * 90 + 250}ms`;
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        className={`fd-edge${data?.dashed ? " fd-edge-dashed" : ""}${data?.active ? " fd-edge-active" : ""}${data?.dim ? " fd-edge-dim" : ""}`}
        style={{ animationDelay: delay }}
      />
      {!data?.dashed && !reducedMotion() ? (
        <circle r="3" className="fd-pulse">
          <animateMotion dur="3.2s" begin={delay} repeatCount="indefinite" path={path} />
        </circle>
      ) : null}
      {data?.label && data.active ? (
        <EdgeLabelRenderer>
          <div className="fd-label nodrag nopan" style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, animationDelay: delay }}>
            {data.label}
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}

// "area", not "group": React Flow styles its own "group" type.
const nodeTypes = { card: Card, area: Group };
export const edgeTypes = { arrow: Arrow };

function toFlow(model: FlowModel, placed: Placed[], routes: Route[]) {
  const horizontal = model.direction === "RIGHT" || model.direction === "LEFT";
  // Reveal order: along the reading direction.
  const absolute = new Map<string, { x: number; y: number }>();
  for (const p of placed) {
    const parent = p.parent ? absolute.get(p.parent) : undefined;
    absolute.set(p.id, { x: p.x + (parent?.x ?? 0), y: p.y + (parent?.y ?? 0) });
  }
  const sorted = [...model.nodes].sort((a, b) => {
    const pa = absolute.get(a.id)!;
    const pb = absolute.get(b.id)!;
    return horizontal ? pa.x - pb.x || pa.y - pb.y : pa.y - pb.y || pa.x - pb.x;
  });
  const order = new Map(sorted.map((n, i) => [n.id, i]));

  const nodes: Node[] = placed.map((p) => {
    const common = { id: p.id, position: { x: p.x, y: p.y }, ...(p.parent ? { parentId: p.parent, extent: "parent" as const } : {}), draggable: false, selectable: false };
    if (p.kind === "group") {
      const g = model.groups.find((x) => x.id === p.id)!;
      return { ...common, type: "area", data: { title: g.title }, style: { width: p.width, height: p.height }, zIndex: -1 };
    }
    const n = model.nodes.find((x) => x.id === p.id)!;
    return { ...common, type: "card", data: { ...n, order: order.get(n.id) ?? 0, horizontal, dim: false }, style: { width: p.width } };
  });
  const edges: Edge[] = model.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    type: "arrow",
    data: { label: e.label, dashed: e.dashed, order: order.get(e.source) ?? 0, points: routes.find((r) => r.id === e.id)?.points ?? null },
    markerEnd: { type: "arrowclosed", width: 16, height: 16 },
  }));
  return { nodes, edges };
}

/**
 * Draws a Mermaid flowchart as cards and animated connections: React Flow for drawing, ELK for layout.
 * Falls back to Mermaid's own drawing when the definition uses something this cannot show.
 */
export function FlowDiagram({ source }: { source: string }) {
  const [state, setState] = useState<{ nodes: Node[]; edges: Edge[]; width: number; height: number; zoom: number } | "fallback" | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const available = (box.current?.clientWidth ?? 900) - 32;
    parseFlowchart(source)
      .then(async (parsed) => {
        let model = toModel(parsed);
        if (!model.nodes.length) throw new Error("empty");
        const sideways = model.direction === "RIGHT" || model.direction === "LEFT";
        const fits = (r: { width: number }) => r.width <= available * 1.15;
        // Try, in order: as written; narrower cards; top to bottom. If nothing fits the page, keep it as
        // written with normal cards and let people drag or open it full screen.
        let result = await layout(model);
        if (!fits(result) && sideways) {
          const down: FlowModel = { ...model, direction: "DOWN" };
          const flipped = await layout(down);
          if (fits(flipped)) {
            model = down;
            result = flipped;
          }
        }
        // Never shrink below 80%: a bigger diagram starts at its left edge, and people drag or open it full screen.
        const zoom = Math.max(0.8, Math.min(1, available / result.width));
        if (!cancelled) setState({ ...toFlow(model, result.placed, result.routes), width: result.width, height: result.height * zoom, zoom });
      })
      .catch(() => !cancelled && setState("fallback"));
    return () => {
      cancelled = true;
    };
  }, [source]);

  const height = useMemo(() => (state && state !== "fallback" ? Math.max(state.height + 40, 160) : 240), [state]);
  const pannable = !!state && state !== "fallback" && state.width * state.zoom > (box.current?.clientWidth ?? 0);

  // Hovering a box shows its connections and their labels, and dims everything else.
  const [hovered, setHovered] = useState<string | null>(null);
  const view = useMemo(() => {
    if (!state || state === "fallback") return null;
    const linked = new Set<string>();
    if (hovered) {
      linked.add(hovered);
      for (const e of state.edges) if (e.source === hovered || e.target === hovered) linked.add(e.source).add(e.target);
    }
    return {
      nodes: state.nodes.map((n) => (n.type === "card" ? { ...n, data: { ...n.data, dim: !!hovered && !linked.has(n.id) } } : n)),
      edges: state.edges.map((e) => {
        const active = !!hovered && (e.source === hovered || e.target === hovered);
        return { ...e, data: { ...e.data, active, dim: !!hovered && !active } };
      }),
    };
  }, [state, hovered]);
  // The entrance plays once; after that nothing re-animates when hovering changes the view.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!state || state === "fallback") return;
    const id = window.setTimeout(() => setSettled(true), 2500);
    return () => window.clearTimeout(id);
  }, [state]);
  const onEnter = useCallback((_: unknown, node: Node) => node.type === "card" && setHovered(node.id), []);
  const onLeave = useCallback(() => setHovered(null), []);

  if (state === "fallback") return <Mermaid source={source} />;
  return (
    <div className="fd" ref={box} style={{ height }} data-motion={reducedMotion() ? "reduced" : "full"} data-pannable={pannable || undefined} data-settled={settled || undefined}>
      {pannable ? <span className="fd-hint">Drag to explore · full screen ⤢</span> : null}
      {state ? (
        <ReactFlow
          nodes={view!.nodes}
          edges={view!.edges}
          onNodeMouseEnter={onEnter}
          onNodeMouseLeave={onLeave}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          {...(state.width * state.zoom <= (box.current?.clientWidth ?? 0) ? { fitView: true, fitViewOptions: { padding: 0.04, maxZoom: 1 } } : { defaultViewport: { x: 16, y: 16, zoom: state.zoom } })}
          minZoom={0.2}
          maxZoom={2}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          zoomOnScroll={false}
          panOnScroll={false}
          preventScrolling={false}
          zoomOnDoubleClick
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
