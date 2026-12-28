import { DiagramCanvas } from "./DiagramCanvas";
import { DIAGRAM_SIZES } from "@specline/contract";
import { useId, useState } from "react";
import { parseDiagram } from "./mermaid";
import { type SeqItem, type SeqModel, toSequence } from "./sequence";
import { Frame, Legend, tint, useDiagram } from "./shared";

const FRAME_WORD: Record<string, string> = { alt: "if", opt: "only if", loop: "repeat", par: "at the same time", else: "otherwise", and: "and" };
const ACTOR_TOP_WITH_BOXES = 34;

type Message = Extract<SeqItem, { kind: "message" }>;
type Note = Extract<SeqItem, { kind: "note" }>;
type Row = { kind: "message"; it: Message; y: number; arrow: number; span: number; self: boolean } | { kind: "note"; it: Note; y: number; span: number; xs: number[] };
interface FrameBox { start: number; end: number; type: string; label: string; depth: number; elses: { y: number; type: string; label: string }[] }

/** Places participants in columns and every message, note and frame on its own line, top to bottom. */
export function layoutSequence(model: SeqModel, available: number) {
  const { minColumn, maxColumn } = DIAGRAM_SIZES.sequence;
  const width = Math.max(available, 600);
  const col = Math.max(minColumn, Math.min(maxColumn, width / Math.max(model.actors.length, 1)));
  const total = col * model.actors.length;
  const x = new Map(model.actors.map((a, i) => [a.id, col * (i + 0.5)]));
  const at = (id: string) => x.get(id) ?? 0;
  const actorTop = model.boxes.length ? ACTOR_TOP_WITH_BOXES : 0;
  let y = actorTop + 44 + 26;
  const rows: Row[] = [];
  const frames: FrameBox[] = [];
  const open: number[] = [];
  for (const it of model.items) {
    if (it.kind === "message") {
      const self = it.from === it.to;
      const want = it.text.length * 7.2 + 44;
      const span = self
        ? Math.min(Math.max(want, col * 1.3), total - at(it.from) - 48)
        : Math.min(Math.max(want, Math.abs(at(it.to) - at(it.from)) + col * 0.5), total - 8);
      const lines = Math.max(1, Math.ceil(want / Math.max(span, 90)));
      const arrow = self ? 20 : 8 + lines * 17 + 9;
      rows.push({ kind: "message", it, y, arrow, span, self });
      y += self ? Math.max(64, lines * 17 + 34) : arrow + 18;
    } else if (it.kind === "note") {
      const xs = it.actors.map(at);
      const want = it.text.length * 7 + 34;
      const span = Math.min(total - 8, Math.max(want > 420 ? 420 : want, Math.max(...xs) - Math.min(...xs) + col * 0.85));
      const lines = Math.max(1, Math.ceil(want / Math.max(span, 80)));
      rows.push({ kind: "note", it, y, span, xs });
      y += 14 + lines * 17 + 22;
    } else if (it.kind === "frame") {
      frames.push({ start: y, end: y, type: it.type, label: it.label, depth: open.length, elses: [] });
      open.push(frames.length - 1);
      y += 36;
    } else if (it.kind === "else") {
      const f = frames[open.at(-1) ?? -1];
      if (f) f.elses.push({ y: y + 2, type: it.type, label: it.label });
      y += 34;
    } else {
      const f = frames[open.pop() ?? -1];
      if (f) f.end = y + 6;
      y += 20;
    }
  }
  return { col, total, height: y + 14, x: at, actorTop, rows, frames };
}

interface SequenceDb {
  getActors(): Map<string, { name: string; description: string; type: string }>;
  getActorKeys(): string[];
  getBoxes(): { name: string; actorKeys: string[] }[];
  getMessages(): Parameters<typeof toSequence>[0]["messages"];
}

/** A flow over time: owner bands, participant chips, numbered messages, frames for branches. */
export function SequenceDiagram({ source }: { source: string }) {
  const [hovered, setHovered] = useState<string | null>(null);
  const marker = `arrow${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const { ref, data, error } = useDiagram(source, async (available) => {
    const db = await parseDiagram<SequenceDb>(source);
    const model = toSequence({ actors: db.getActors(), order: db.getActorKeys(), boxes: db.getBoxes(), messages: db.getMessages() });
    return { model, layout: layoutSequence(model, available) };
  });
  if (!data) return <Frame frameRef={ref} error={error} source={source} label="Sequence diagram" />;

  const { model, layout } = data;
  const { col, total, height, x, actorTop, rows, frames } = layout;
  const involved = (r: Row) => (r.kind === "message" ? r.it.from === hovered || r.it.to === hovered : r.it.actors.includes(hovered ?? ""));
  const rowClass = (r: Row) => (hovered ? (involved(r) ? "on" : "dim") : "");

  return (
    <DiagramCanvas label="Sequence" legend={<Legend used={[]} hint="Hover a participant to follow its messages" />}>
      <div className="sq" style={{ width: total, height }}>
        {model.boxes.map((b, i) => {
          const xs = model.actors.filter((a) => a.box === i).map((a) => x(a.id));
          if (!xs.length) return null;
          const left = Math.min(...xs) - col / 2 + 5;
          const right = Math.max(...xs) + col / 2 - 5;
          return (
            <div key={i} className="band" data-st={tint(b.status)} style={{ left, width: right - left, height }}>
              <span>{b.label}</span>
            </div>
          );
        })}
        <svg width={total} height={height} aria-hidden="true">
          <defs>
            <marker id={marker} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" className="ah" />
            </marker>
          </defs>
          {model.actors.map((a) => (
            <line key={a.id} className="life" x1={x(a.id)} x2={x(a.id)} y1={actorTop + 44} y2={height - 6} />
          ))}
          {frames.flatMap((f, i) =>
            f.elses.map((e, j) => <line key={`${i}-${j}`} className="else" x1={10 + f.depth * 10} x2={total - 10 - f.depth * 10} y1={e.y} y2={e.y} />),
          )}
          {rows.map((r, i) => {
            if (r.kind !== "message") return null;
            const x1 = x(r.it.from), x2 = x(r.it.to), ay = r.y + r.arrow;
            const d = r.self ? `M${x1},${ay} h40 v22 h-36` : `M${x1},${ay} L${x2 + (x2 > x1 ? -3 : 3)},${ay}`;
            return <path key={i} className={["msg", r.it.dashed ? "dashed" : "", rowClass(r)].join(" ")} d={d} markerEnd={`url(#${marker})`} />;
          })}
        </svg>
        {frames.map((f, i) => {
          const inset = 10 + f.depth * 10;
          return (
            <div key={i}>
              <div className="frame" style={{ left: inset, top: f.start, width: total - inset * 2, height: f.end - f.start }} />
              <span className="frame-tag" style={{ left: inset + 12, top: f.start - 10 }}>
                <b>{FRAME_WORD[f.type] ?? f.type}</b>
                {f.label}
              </span>
              {f.elses.map((e, j) => (
                <span key={j} className="frame-tag" style={{ left: inset + 12, top: e.y - 11 }}>
                  <b>{FRAME_WORD[e.type] ?? e.type}</b>
                  {e.label}
                </span>
              ))}
            </div>
          );
        })}
        {model.actors.map((a) => (
          <div
            key={a.id}
            className={["actor", hovered ? (a.id === hovered ? "on" : "dim") : ""].join(" ")}
            data-st={a.person ? "none" : tint(a.status)}
            style={{ left: x(a.id) - col / 2 + 12, width: col - 24, top: actorTop }}
            onMouseEnter={() => setHovered(a.id)}
            onMouseLeave={() => setHovered(null)}
          >
            {a.name}
          </div>
        ))}
        {rows.map((r, i) => {
          if (r.kind === "message") {
            const x1 = x(r.it.from), x2 = x(r.it.to);
            const left = r.self ? x1 + 48 : Math.max(4, Math.min(total - r.span - 4, (x1 + x2) / 2 - r.span / 2));
            return (
              <div key={i} className={["label", r.self ? "self" : "", hovered && !involved(r) ? "dim" : ""].join(" ")} style={{ left, width: r.span, top: r.y + (r.self ? 12 : 8) }}>
                {r.it.number !== null ? <span className="no">{r.it.number}</span> : null}
                <span>{r.it.text}</span>
              </div>
            );
          }
          const c = (Math.min(...r.xs) + Math.max(...r.xs)) / 2;
          const left = Math.max(4, c - r.span / 2);
          return (
            <div key={i} className={["note", hovered && !involved(r) ? "dim" : ""].join(" ")} style={{ left, width: Math.min(r.span, total - left - 4), top: r.y + 7 }}>
              {r.it.text}
            </div>
          );
        })}
      </div>
    </DiagramCanvas>
  );
}
