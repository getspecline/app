import type { ElkExtendedEdge, ElkNode } from "elkjs/lib/elk.bundled.js";
import { DIAGRAM_SIZES } from "@specline/contract";
import type { ErModel } from "./er";
import type { Point } from "./geometry";
import type { FlowModel, FlowNode } from "./model";
import type { StateModel, StateNode } from "./state";

let instance: Promise<{ layout(graph: ElkNode): Promise<ElkNode> }> | null = null;
/** ELK, loaded with the first diagram that needs it. */
const elk = {
  layout: async (graph: ElkNode) => {
    instance ??= import("elkjs/lib/elk.bundled.js").then(({ default: ELK }) => new ELK());
    return (await instance).layout(graph);
  },
};

export interface Placed {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Routed {
  id: string;
  from: string;
  to: string;
  label: string | null;
  dashed: boolean;
  points: Point[];
  /** Where the layout put the label, when it reserved room for it. */
  labelAt?: Point;
  /** False for a line without an arrow head, like a note's. */
  head?: boolean;
}
export interface Layout {
  width: number;
  height: number;
  areas: (Placed & { title: string })[];
  boxes: (Placed & { node: FlowNode })[];
  edges: Routed[];
}

/** Every edge ELK routed, wherever it put it in the hierarchy. Points are in root coordinates. */
function routes(node: ElkNode, out: Map<string, Point[]> = new Map()) {
  for (const e of (node.edges ?? []) as ElkExtendedEdge[]) {
    const s = e.sections?.[0];
    if (s) out.set(e.id, [s.startPoint, ...(s.bendPoints ?? []), s.endPoint]);
  }
  for (const child of node.children ?? []) routes(child, out);
  return out;
}

/** The centre of each edge label ELK placed, in root coordinates. */
function labelPoints(node: ElkNode, out: Map<string, Point> = new Map()) {
  for (const e of (node.edges ?? []) as ElkExtendedEdge[]) {
    const l = e.labels?.[0];
    if (l?.x !== undefined && l.y !== undefined) out.set(e.id, { x: l.x + (l.width ?? 0) / 2, y: l.y + (l.height ?? 0) / 2 });
  }
  for (const child of node.children ?? []) labelPoints(child, out);
  return out;
}

const SYSTEM = DIAGRAM_SIZES.system;

/**
 * A system or concept diagram: groups as soft areas, components as boxes of one size. Laid out left to
 * right, or top to bottom when that is narrower and left to right would not fit.
 */
export async function layoutSystem(model: FlowModel, available: number, labelsAlways: boolean): Promise<Layout> {
  const children = (parent: string | null): ElkNode[] => [
    ...model.groups
      .filter((g) => g.parent === parent)
      .map((g) => {
        const members = model.nodes.filter((n) => n.parent === g.id);
        const elsewhere = members.length > 0 && members.every((n) => n.status === "separate");
        return {
          id: g.id,
          layoutOptions: { "elk.padding": "[top=42,left=16,bottom=16,right=16]", ...(elsewhere ? { "elk.layered.layering.layerConstraint": "LAST" } : {}) },
          children: children(g.id),
        };
      }),
    ...model.nodes.filter((n) => n.parent === parent).map((n) => ({ id: n.id, width: SYSTEM.width, height: SYSTEM.height })),
  ];
  const known = new Set([...model.nodes.map((n) => n.id), ...model.groups.map((g) => g.id)]);
  const edges = model.edges.filter((e) => known.has(e.source) && known.has(e.target));
  const options = (dir: "RIGHT" | "DOWN") => ({
    "elk.algorithm": "layered",
    "elk.direction": dir,
    "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
    "elk.layered.crossingMinimization.forceNodeModelOrder": "false",
    "elk.hierarchyHandling": "INCLUDE_CHILDREN",
    "elk.edgeRouting": "ORTHOGONAL",
    "elk.layered.spacing.nodeNodeBetweenLayers": dir === "RIGHT" ? (labelsAlways ? "170" : "48") : "64",
    "elk.spacing.nodeNode": dir === "RIGHT" ? "16" : "28",
    "elk.layered.mergeEdges": "true",
    "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
    "elk.padding": "[top=6,left=6,bottom=6,right=6]",
    "elk.spacing.edgeNode": "16",
    "elk.json.edgeCoords": "ROOT",
  });
  const run = (dir: "RIGHT" | "DOWN"): Promise<ElkNode> =>
    elk.layout({ id: "root", layoutOptions: options(dir), children: children(null), edges: edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })) });
  let graph = await run("RIGHT");
  if ((graph.width ?? 0) * 0.8 > available) {
    const down = await run("DOWN");
    if ((down.width ?? 0) < (graph.width ?? 0)) graph = down;
  }

  const groupTitle = new Map(model.groups.map((g) => [g.id, g.title]));
  const nodes = new Map(model.nodes.map((n) => [n.id, n]));
  const areas: Layout["areas"] = [];
  const boxes: Layout["boxes"] = [];
  const place = (node: ElkNode, ox: number, oy: number) => {
    for (const c of node.children ?? []) {
      const at = { id: c.id, x: ox + (c.x ?? 0), y: oy + (c.y ?? 0), width: c.width ?? 0, height: c.height ?? 0 };
      if (groupTitle.has(c.id)) {
        areas.push({ ...at, title: groupTitle.get(c.id)! });
        place(c, at.x, at.y);
      } else boxes.push({ ...at, node: nodes.get(c.id)! });
    }
  };
  place(graph, 0, 0);
  const points = routes(graph);
  return {
    width: graph.width ?? 0,
    height: graph.height ?? 0,
    areas,
    boxes,
    edges: edges.flatMap((e) => (points.has(e.id) ? [{ id: e.id, from: e.source, to: e.target, label: e.label, dashed: e.dashed, points: points.get(e.id)! }] : [])),
  };
}

const DATA = DIAGRAM_SIZES.data;

/** A data model: tables as cards with a row per column, references as arrows. */
export async function layoutData(model: ErModel) {
  const graph: ElkNode = await elk.layout({
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.layered.mergeEdges": "true",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.layered.spacing.nodeNodeBetweenLayers": "64",
      "elk.spacing.nodeNode": "22",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.spacing.edgeNode": "16",
      "elk.json.edgeCoords": "ROOT",
    },
    children: model.tables.map((t) => ({ id: t.id, width: DATA.width, height: DATA.head + 8 + t.columns.length * DATA.row })),
    edges: model.relations.map((r) => ({ id: r.id, sources: [r.from], targets: [r.to] })),
  });
  const points = routes(graph);
  const tables = new Map(model.tables.map((t) => [t.id, t]));
  return {
    width: graph.width ?? 0,
    height: graph.height ?? 0,
    tables: (graph.children ?? []).map((c) => ({ id: c.id, x: c.x ?? 0, y: c.y ?? 0, width: c.width ?? 0, height: c.height ?? 0, table: tables.get(c.id)! })),
    edges: model.relations.flatMap((r): Routed[] => (points.has(r.id) ? [{ id: r.id, from: r.from, to: r.to, label: r.label, dashed: false, points: points.get(r.id)! }] : [])),
  };
}

const STATE = DIAGRAM_SIZES.state;
/** Room for a transition label, as drawn by `.lbl.show`: 11.5px bold text in a pill. */
const labelSize = (text: string) => ({ width: Math.ceil(text.length * 6.6) + 22, height: 22 });

export interface StateLayout {
  width: number;
  height: number;
  areas: (Placed & { title: string })[];
  boxes: (Placed & { node: StateNode })[];
  edges: Routed[];
}

/**
 * A state diagram: states as boxes of one size, start and end as dots, composite states as areas, every
 * transition labelled. Laid out left to right, or top to bottom when that is narrower and left to right
 * would not fit.
 */
export async function layoutState(model: StateModel, available: number): Promise<StateLayout> {
  const size = (n: StateNode, dir: "RIGHT" | "DOWN") => {
    if (n.kind === "start" || n.kind === "end") return { width: STATE.point, height: STATE.point };
    if (n.kind === "choice") return { width: STATE.point + 8, height: STATE.point + 8 };
    if (n.kind === "bar") return dir === "RIGHT" ? { width: 8, height: STATE.bar } : { width: STATE.bar, height: 8 };
    // A note wraps at the state width, about 25 characters to a line.
    if (n.kind === "note") return { width: STATE.width, height: 16 + Math.max(1, Math.ceil(n.title.length / 25)) * 17 };
    return { width: STATE.width, height: STATE.height };
  };
  const children = (parent: string | null, dir: "RIGHT" | "DOWN"): ElkNode[] => [
    ...model.groups
      .filter((g) => g.parent === parent)
      .map((g) => ({ id: g.id, layoutOptions: { "elk.padding": `[top=${g.title ? 42 : 16},left=16,bottom=16,right=16]` }, children: children(g.id, dir) })),
    ...model.nodes.filter((n) => n.parent === parent).map((n) => ({ id: n.id, ...size(n, dir) })),
  ];
  const options = (dir: "RIGHT" | "DOWN") => ({
    "elk.algorithm": "layered",
    "elk.direction": dir,
    "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
    "elk.hierarchyHandling": "INCLUDE_CHILDREN",
    "elk.edgeRouting": "ORTHOGONAL",
    "elk.layered.spacing.nodeNodeBetweenLayers": "40",
    "elk.layered.spacing.edgeNodeBetweenLayers": "14",
    "elk.spacing.nodeNode": "24",
    "elk.spacing.edgeEdge": "14",
    "elk.spacing.edgeLabel": "4",
    "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
    "elk.padding": "[top=6,left=6,bottom=6,right=6]",
    "elk.spacing.edgeNode": "16",
    "elk.json.edgeCoords": "ROOT",
  });
  const run = (dir: "RIGHT" | "DOWN"): Promise<ElkNode> =>
    elk.layout({
      id: "root",
      layoutOptions: options(dir),
      children: children(null, dir),
      edges: model.edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target], labels: e.label ? [{ text: e.label, ...labelSize(e.label), layoutOptions: { "elk.edgeLabels.inline": "true" } }] : [] })),
    });
  let graph = await run("RIGHT");
  if ((graph.width ?? 0) > available) {
    const down = await run("DOWN");
    if ((down.width ?? 0) < (graph.width ?? 0)) graph = down;
  }

  const groupTitle = new Map(model.groups.map((g) => [g.id, g.title]));
  const nodes = new Map(model.nodes.map((n) => [n.id, n]));
  const areas: StateLayout["areas"] = [];
  const boxes: StateLayout["boxes"] = [];
  const place = (node: ElkNode, ox: number, oy: number) => {
    for (const c of node.children ?? []) {
      const at = { id: c.id, x: ox + (c.x ?? 0), y: oy + (c.y ?? 0), width: c.width ?? 0, height: c.height ?? 0 };
      if (groupTitle.has(c.id)) {
        areas.push({ ...at, title: groupTitle.get(c.id)! });
        place(c, at.x, at.y);
      } else boxes.push({ ...at, node: nodes.get(c.id)! });
    }
  };
  place(graph, 0, 0);
  const points = routes(graph);
  const labels = labelPoints(graph);
  return {
    width: graph.width ?? 0,
    height: graph.height ?? 0,
    areas,
    boxes,
    edges: model.edges.flatMap((e): Routed[] =>
      points.has(e.id) ? [{ id: e.id, from: e.source, to: e.target, label: e.label, dashed: e.note, head: !e.note, points: points.get(e.id)!, labelAt: labels.get(e.id) }] : [],
    ),
  };
}
