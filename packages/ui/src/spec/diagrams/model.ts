/** A flowchart as specline draws it: boxes, groups and arrows, read from a Mermaid definition. */
export type Status = "new" | "changed" | "separate" | "unchanged" | null;

export interface FlowNode {
  id: string;
  /** Step number from labels like "1. Initiate: …". */
  step: string | null;
  title: string;
  detail: string | null;
  status: Status;
  shape: "card" | "database";
  parent: string | null;
}

export interface FlowGroup {
  id: string;
  title: string;
  parent: string | null;
}

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  label: string | null;
  dashed: boolean;
}

export interface FlowModel {
  direction: "RIGHT" | "DOWN" | "LEFT" | "UP";
  nodes: FlowNode[];
  groups: FlowGroup[];
  edges: FlowEdge[];
}

const STATUSES = ["new", "changed", "separate", "unchanged"] as const;
export const clean = (text: string) =>
  text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .trim();

/** Splits a box label into a step number, a title and a detail line. */
export function splitLabel(raw: string): Pick<FlowNode, "step" | "title" | "detail"> {
  const text = clean(raw);
  const numbered = /^(\d+)\.\s*([^:\n]+):\s*([\s\S]*)$/.exec(text);
  if (numbered) return { step: numbered[1]!, title: numbered[2]!.trim(), detail: numbered[3]!.trim() || null };
  const [first, ...rest] = text.split("\n");
  if (rest.length) return { step: null, title: first!.trim(), detail: rest.join(" ").trim() };
  const dot = text.indexOf(" · ");
  if (dot > 0) return { step: null, title: text.slice(0, dot).trim(), detail: text.slice(dot + 3).trim() };
  return { step: null, title: text, detail: null };
}

interface MermaidVertex { id: string; text?: string; classes: string[]; type?: string }
interface MermaidEdge { start: string; end: string; text: string; stroke?: string }
interface MermaidSubGraph { id: string; title: string; nodes: string[] }

/** Builds the model from what Mermaid's flowchart parser produced. */
export function toModel(input: { direction?: string; vertices: MermaidVertex[]; edges: MermaidEdge[]; subGraphs: MermaidSubGraph[] }): FlowModel {
  const subs = input.subGraphs;
  // The innermost group containing an id is its parent.
  const parentOf = (id: string) =>
    subs.filter((s) => s.id !== id && s.nodes.includes(id)).sort((a, b) => a.nodes.length - b.nodes.length)[0]?.id ?? null;
  const groupIds = new Set(subs.map((s) => s.id));
  const dir = (input.direction ?? "TB").toUpperCase();
  return {
    direction: dir === "LR" ? "RIGHT" : dir === "RL" ? "LEFT" : dir === "BT" ? "UP" : "DOWN",
    groups: subs.map((s) => ({ id: s.id, title: clean(s.title), parent: parentOf(s.id) })),
    nodes: input.vertices
      .filter((v) => !groupIds.has(v.id))
      .map((v) => ({
        id: v.id,
        ...splitLabel(v.text ?? v.id),
        status: (STATUSES.find((s) => v.classes.includes(s)) ?? null) as Status,
        shape: v.type === "cylinder" ? "database" : "card",
        parent: parentOf(v.id),
      })),
    edges: input.edges.map((e, i) => ({
      id: `e${i}`,
      source: e.start,
      target: e.end,
      label: e.text ? clean(e.text) : null,
      dashed: e.stroke === "dotted",
    })),
  };
}
