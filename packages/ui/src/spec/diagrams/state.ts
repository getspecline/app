import { clean, splitLabel, type Status } from "./model";

/** A state diagram as specline draws it: states as boxes, composite states as areas, transitions as labelled arrows. */
export type StateKind = "state" | "start" | "end" | "choice" | "bar" | "note";

export interface StateNode {
  id: string;
  kind: StateKind;
  title: string;
  detail: string | null;
  status: Status;
  parent: string | null;
}

export interface StateGroup {
  id: string;
  title: string;
  parent: string | null;
}

export interface StateEdge {
  id: string;
  source: string;
  target: string;
  label: string | null;
  /** A note's dotted line, with no arrow head. */
  note: boolean;
}

export interface StateModel {
  nodes: StateNode[];
  groups: StateGroup[];
  edges: StateEdge[];
}

/** What Mermaid's state parser hands its own renderer (`db.getData()`). */
export interface MermaidStateNode { id: string; shape: string; label?: string | string[]; description?: string | string[]; cssClasses?: string; parentId?: string; isGroup?: boolean }
export interface MermaidStateEdge { id: string; start: string; end: string; label?: string; classes?: string }

const STATUSES = ["new", "changed", "separate", "unchanged"] as const;
const KIND: Record<string, StateKind> = { stateStart: "start", stateEnd: "end", choice: "choice", fork: "bar", join: "bar", note: "note" };
const NOTE_WRAPPER = "----parent";
const text = (value: string | string[] | undefined) => (Array.isArray(value) ? value.join("\n") : (value ?? ""));

export function toStates(input: { nodes: MermaidStateNode[]; edges: MermaidStateEdge[] }): StateModel {
  const byId = new Map(input.nodes.map((n) => [n.id, n]));
  // Mermaid wraps a note in a group named after the state it annotates (`Id----parent`); the note
  // belongs where that state is.
  const parentOf = (n: MermaidStateNode): string | null => {
    const owner = n.parentId?.endsWith(NOTE_WRAPPER) ? byId.get(n.parentId.slice(0, -NOTE_WRAPPER.length)) : undefined;
    return owner ? (owner.parentId ?? null) : (n.parentId ?? null);
  };
  const groups: StateGroup[] = [];
  const nodes: StateNode[] = [];
  for (const n of input.nodes) {
    if (n.shape === "noteGroup") continue;
    if (n.isGroup) {
      groups.push({ id: n.id, title: n.shape === "divider" ? "" : splitLabel(text(n.label)).title, parent: parentOf(n) });
      continue;
    }
    const kind = KIND[n.shape] ?? "state";
    // A state with a second line (`Id : detail`) has it as its description.
    const label = [text(n.label), text(n.description)].filter(Boolean).join("\n");
    const classes = (n.cssClasses ?? "").split(/\s+/);
    nodes.push({
      id: n.id,
      kind,
      ...(kind === "state" ? splitLabel(label || n.id) : { title: kind === "note" ? clean(label).replace(/\s*\n\s*/g, " ") : "", detail: null }),
      status: kind === "state" ? ((STATUSES.find((s) => classes.includes(s)) ?? null) as Status) : null,
      parent: parentOf(n),
    });
  }
  const known = new Set([...nodes.map((n) => n.id), ...groups.map((g) => g.id)]);
  return {
    nodes,
    groups,
    edges: input.edges
      .filter((e) => known.has(e.start) && known.has(e.end))
      .map((e, i) => ({
        id: `t${i}`,
        source: e.start,
        target: e.end,
        label: clean(e.label ?? "").replace(/\s*\n\s*/g, " ") || null,
        note: (e.classes ?? "").includes("note-edge"),
      })),
  };
}
