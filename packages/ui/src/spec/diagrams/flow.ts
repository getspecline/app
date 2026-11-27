import { parseDiagram } from "./mermaid";
import { type FlowModel, toModel } from "./model";

interface FlowDb {
  getVertices(): Map<string, { id: string; text?: string; classes: string[]; type?: string }>;
  getEdges(): { start: string; end: string; text: string; stroke?: string }[];
  getSubGraphs(): { id: string; title: string; nodes: string[] }[];
  getDirection(): string | undefined;
}

/** Reads a flowchart with Mermaid's own parser, so specs keep plain Mermaid syntax. */
export async function parseFlowchart(source: string): Promise<FlowModel> {
  const db = await parseDiagram<FlowDb>(source);
  return toModel({ direction: db.getDirection(), vertices: [...db.getVertices().values()], edges: db.getEdges(), subGraphs: db.getSubGraphs() });
}
