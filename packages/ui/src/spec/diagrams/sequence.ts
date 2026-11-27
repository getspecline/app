import type { Status } from "./model";

/** A sequence diagram as specline draws it, read from Mermaid's parser. */
export interface SeqActor {
  id: string;
  name: string;
  person: boolean;
  /** Ownership from the box the participant sits in: `box New in this feature`. */
  status: Status;
  box: number | null;
}

export interface SeqBox {
  label: string;
  status: Status;
}

export type SeqItem =
  | { kind: "message"; from: string; to: string; text: string; dashed: boolean; number: number | null }
  | { kind: "note"; actors: string[]; text: string }
  | { kind: "frame"; label: string; type: string }
  | { kind: "else"; label: string; type: string }
  | { kind: "end" };

export interface SeqModel {
  actors: SeqActor[];
  boxes: SeqBox[];
  items: SeqItem[];
}

const T = { SOLID: 0, DOTTED: 1, NOTE: 2, SOLID_CROSS: 3, DOTTED_CROSS: 4, SOLID_OPEN: 5, DOTTED_OPEN: 6, LOOP_START: 10, LOOP_END: 11, ALT_START: 12, ALT_ELSE: 13, ALT_END: 14, OPT_START: 15, OPT_END: 16, PAR_START: 19, PAR_AND: 20, PAR_END: 21, CRITICAL_START: 27, CRITICAL_OPTION: 28, CRITICAL_END: 29, BREAK_START: 30, BREAK_END: 31, SOLID_POINT: 24, DOTTED_POINT: 25, AUTONUMBER: 26, BIDIRECTIONAL_SOLID: 33, BIDIRECTIONAL_DOTTED: 34 };
const DOTTED = new Set([T.DOTTED, T.DOTTED_CROSS, T.DOTTED_OPEN, T.DOTTED_POINT, T.BIDIRECTIONAL_DOTTED]);
const ARROWS = new Set([T.SOLID, T.DOTTED, T.SOLID_CROSS, T.DOTTED_CROSS, T.SOLID_OPEN, T.DOTTED_OPEN, T.SOLID_POINT, T.DOTTED_POINT, T.BIDIRECTIONAL_SOLID, T.BIDIRECTIONAL_DOTTED]);
const FRAME_START: Record<number, string> = { [T.LOOP_START]: "loop", [T.ALT_START]: "alt", [T.OPT_START]: "opt", [T.PAR_START]: "par", [T.CRITICAL_START]: "critical", [T.BREAK_START]: "break" };
const FRAME_ELSE: Record<number, string> = { [T.ALT_ELSE]: "else", [T.PAR_AND]: "and", [T.CRITICAL_OPTION]: "option" };
const FRAME_END = new Set([T.LOOP_END, T.ALT_END, T.OPT_END, T.PAR_END, T.CRITICAL_END, T.BREAK_END]);

const statusOf = (label: string): Status => {
  const word = label.trim().split(/[\s:]/)[0]?.toLowerCase();
  return word === "new" || word === "changed" || word === "separate" || word === "unchanged" ? word : null;
};
const clean = (text: string) => text.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").trim();

interface MermaidActor { name: string; description: string; type: string; box?: { name: string } }
interface MermaidMessage { from?: string; to?: string; message: string | { start?: number; step?: number; visible: boolean }; type?: number; placement?: string | number }

export function toSequence(input: { actors: Map<string, MermaidActor> | Record<string, MermaidActor>; order: string[]; boxes: { name: string; actorKeys: string[] }[]; messages: MermaidMessage[] }): SeqModel {
  const actorMap = input.actors instanceof Map ? input.actors : new Map(Object.entries(input.actors));
  const boxes: SeqBox[] = input.boxes.map((b) => ({ label: clean(b.name), status: statusOf(b.name) }));
  const actors: SeqActor[] = input.order.map((id) => {
    const a = actorMap.get(id)!;
    const box = input.boxes.findIndex((b) => b.actorKeys.includes(id));
    return { id, name: clean(a.description || a.name), person: a.type === "actor", status: box >= 0 ? boxes[box]!.status : null, box: box >= 0 ? box : null };
  });

  let numbering: { next: number; step: number } | null = null;
  const items: SeqItem[] = [];
  for (const m of input.messages) {
    const type = m.type ?? -1;
    if (type === T.AUTONUMBER && typeof m.message === "object") {
      numbering = m.message.visible ? { next: m.message.start ?? 1, step: m.message.step ?? 1 } : null;
    } else if (ARROWS.has(type) && m.from && m.to) {
      items.push({ kind: "message", from: m.from, to: m.to, text: clean(String(m.message)), dashed: DOTTED.has(type), number: numbering ? numbering.next : null });
      if (numbering) numbering.next += numbering.step;
    } else if (type === T.NOTE && m.from) {
      items.push({ kind: "note", actors: [...new Set([m.from, m.to ?? m.from])], text: clean(String(m.message)) });
    } else if (FRAME_START[type]) {
      items.push({ kind: "frame", type: FRAME_START[type]!, label: clean(String(m.message)) });
    } else if (FRAME_ELSE[type]) {
      items.push({ kind: "else", type: FRAME_ELSE[type]!, label: clean(String(m.message)) });
    } else if (FRAME_END.has(type)) {
      items.push({ kind: "end" });
    }
  }
  return { actors, boxes, items };
}
