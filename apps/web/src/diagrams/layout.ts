import ELK, { type ElkNode } from "elkjs/lib/elk.bundled.js";
import { DIAGRAM_SIZES } from "@specline/contract";
import type { FlowModel } from "./model";

/** Every box in a system diagram is the same size: the template decides it, not the text. */
export const CARD_WIDTH = DIAGRAM_SIZES.system.width;
export const CARD_HEIGHT = DIAGRAM_SIZES.system.height;

export interface Route {
  id: string;
  /** Absolute points from source to target, as routed by ELK around the boxes. */
  points: { x: number; y: number }[];
}

export interface Placed {
  id: string;
  kind: "node" | "group";
  x: number;
  y: number;
  width: number;
  height: number;
  parent: string | null;
}

const elk = new ELK();

/** Places boxes and groups with ELK's layered layout; positions are relative to the parent group. */
export async function layout(
  model: FlowModel,
  layerGap: number = DIAGRAM_SIZES.system.layerGap,
): Promise<{ placed: Placed[]; routes: Route[]; width: number; height: number }> {
  const children = (parent: string | null): ElkNode[] => [
    ...model.groups
      .filter((g) => g.parent === parent)
      .map((g) => ({
        id: g.id,
        layoutOptions: { "elk.padding": "[top=44,left=20,bottom=20,right=20]" },
        children: children(g.id),
      })),
    ...model.nodes.filter((n) => n.parent === parent).map((n) => ({ id: n.id, width: CARD_WIDTH, height: CARD_HEIGHT })),
  ];
  const graph: ElkNode = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": model.direction,
      "elk.hierarchyHandling": "INCLUDE_CHILDREN",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.layered.spacing.nodeNodeBetweenLayers": String(layerGap),
      "elk.spacing.nodeNode": String(DIAGRAM_SIZES.system.nodeGap),
      // Arrows into the same box share a line instead of arriving side by side.
      "elk.layered.mergeEdges": "true",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.padding": "[top=8,left=8,bottom=8,right=8]",
      "elk.spacing.edgeNode": "18",
      "elk.layered.spacing.edgeNodeBetweenLayers": "18",
      // Edge points in root coordinates, so drawing does not have to add up parent offsets.
      "elk.json.edgeCoords": "ROOT",
    },
    children: children(null),
    edges: model.edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
  };
  const result = await elk.layout(graph);
  const placed: Placed[] = [];
  const groupIds = new Set(model.groups.map((g) => g.id));
  const walk = (node: ElkNode, parent: string | null) => {
    for (const child of node.children ?? []) {
      placed.push({
        id: child.id,
        kind: groupIds.has(child.id) ? "group" : "node",
        x: child.x ?? 0,
        y: child.y ?? 0,
        width: child.width ?? CARD_WIDTH,
        height: child.height ?? 60,
        parent,
      });
      walk(child, child.id);
    }
  };
  walk(result, null);
  const routes: Route[] = [];
  const collect = (node: ElkNode) => {
    for (const edge of node.edges ?? []) {
      const section = edge.sections?.[0];
      if (section) routes.push({ id: edge.id, points: [section.startPoint, ...(section.bendPoints ?? []), section.endPoint] });
    }
    for (const child of node.children ?? []) collect(child);
  };
  collect(result);
  return { placed, routes, width: result.width ?? 0, height: result.height ?? 0 };
}
