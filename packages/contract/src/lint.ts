import { DIAGRAM_TEMPLATES, type DiagramTemplate, declaredTemplate, splitBoxLabel } from "./diagrams.ts";

/** The template a diagram is drawn with: the one it declares, or one chosen from its type and shape. */
export function templateFor(source: string): DiagramTemplate | null {
  const declared = declaredTemplate(source);
  if (declared) return declared;
  const kind = /^\s*(?:---[\s\S]*?---\s*)?(?:%%.*\n\s*)*(\w[\w-]*)/.exec(source)?.[1];
  if (kind === "sequenceDiagram") return "sequence";
  if (kind === "erDiagram") return "data";
  if (kind === "flowchart" || kind === "graph") return /^\s*subgraph\b/m.test(source) ? "system" : "steps";
  return null;
}

const NODE = /\b([A-Za-z_][\w-]*)\s*(?:\[\[|\[\(|\(\(|\[\/|\[|\(|\{\{|\{)\s*"([^"]+)"/g;
const NODE_BARE = /\b([A-Za-z_][\w-]*)\s*\[([^\]"[(]+)\]/g;
const ARROW_LABEL = /\|\s*"?([^|"]+?)"?\s*\|/g;
const PARTICIPANT = /^\s*(?:participant|actor)\s+\S+(?:\s+as\s+(.+))?$/gm;
const MESSAGE = /^\s*\S+?\s*-{1,2}[>x)]{1,2}\+?-?\s*\S+?\s*:\s*(.+)$/gm;

/** Problems with the names in one diagram, written so an agent can fix them. */
export function lintDiagram(source: string, where: string): string[] {
  const template = templateFor(source);
  if (!template) return [];
  const rules = DIAGRAM_TEMPLATES[template];
  const notes: string[] = [];
  const titleNote = (title: string) => {
    const words = title.split(/\s+/).filter(Boolean).length;
    if (title.length > rules.title.chars || words > rules.title.words) {
      notes.push(`${where}: "${title}" is too long for a ${template} title (${title.length} characters, ${words} words; keep to ${rules.title.chars} characters and ${rules.title.words} words).`);
    }
  };

  if (template === "steps" || template === "system") {
    const seen = new Map<string, string>();
    // Group (subgraph) names are headings, not boxes.
    const boxes = source.split("\n").filter((line) => !/^\s*subgraph\b/.test(line)).join("\n");
    for (const m of boxes.matchAll(NODE)) seen.set(m[1]!, m[2]!);
    for (const m of boxes.matchAll(NODE_BARE)) if (!seen.has(m[1]!)) seen.set(m[1]!, m[2]!);
    for (const label of seen.values()) {
      const { title, detail } = splitBoxLabel(label);
      titleNote(title);
      if (detail && detail.length > rules.detail.chars) {
        notes.push(`${where}: the detail "${detail}" is ${detail.length} characters; keep it to ${rules.detail.chars}.`);
      }
    }
    if (seen.size > rules.maxBoxes) notes.push(`${where}: ${seen.size} boxes is too many for a ${template} diagram (at most ${rules.maxBoxes}); split it or group boxes.`);
    for (const m of source.matchAll(ARROW_LABEL)) {
      const label = m[1]!.trim();
      if (label.length > rules.arrow.chars) notes.push(`${where}: the arrow label "${label}" is ${label.length} characters; keep it to ${rules.arrow.chars}.`);
    }
  }
  if (template === "sequence") {
    const participants = [...source.matchAll(PARTICIPANT)];
    for (const m of participants) if (m[1]) titleNote(m[1].trim());
    if (participants.length > rules.maxBoxes) notes.push(`${where}: ${participants.length} participants is too many (at most ${rules.maxBoxes}).`);
    for (const m of source.matchAll(MESSAGE)) {
      const label = m[1]!.trim();
      if (label.length > rules.arrow.chars) notes.push(`${where}: the message "${label}" is ${label.length} characters; keep it to ${rules.arrow.chars}.`);
    }
  }
  return notes;
}

/** Problems with the diagram names across a whole spec file, per section heading. */
export function lintDiagrams(markdown: string): string[] {
  const notes: string[] = [];
  let section = "the spec";
  let inside: string[] | null = null;
  for (const line of markdown.split("\n")) {
    if (inside) {
      if (/^```\s*$/.test(line)) {
        notes.push(...lintDiagram(inside.join("\n"), `Diagram in ${section}`));
        inside = null;
      } else inside.push(line);
    } else if (/^```mermaid\s*$/.test(line)) inside = [];
    else if (/^#{1,3} /.test(line)) section = `"${line.replace(/^#+\s*/, "")}"`;
  }
  return notes;
}
