import { DIAGRAM_TEMPLATES, type DiagramTemplate, declaredTemplate, splitBoxLabel } from "./diagrams.ts";
import { SPEC_OUTLINE } from "./outline.ts";

/** The template a diagram is drawn with: the one it declares, or one chosen from its type and shape. */
export function templateFor(source: string): DiagramTemplate | null {
  const declared = declaredTemplate(source);
  if (declared) return declared;
  const kind = /^\s*(?:---[\s\S]*?---\s*)?(?:%%.*\n\s*)*(\w[\w-]*)/.exec(source)?.[1];
  if (kind === "sequenceDiagram") return "sequence";
  if (kind === "erDiagram") return "data";
  if (kind === "stateDiagram-v2" || kind === "stateDiagram") return "state";
  // A flowchart is a steps diagram only when it says so; anything else is drawn as a system.
  if (kind === "flowchart" || kind === "graph") return "system";
  return null;
}

const NODE = /\b([A-Za-z_][\w-]*)\s*(?:\[\[|\[\(|\(\(|\[\/|\[|\(|\{\{|\{)\s*"([^"]+)"/g;
const NODE_BARE = /\b([A-Za-z_][\w-]*)\s*\[([^\]"[(]+)\]/g;
const ARROW_LABEL = /\|\s*"?([^|"]+?)"?\s*\|/g;
const PARTICIPANT = /^\s*(?:participant|actor)\s+\S+(?:\s+as\s+(.+))?$/gm;
const MESSAGE = /^\s*\S+?\s*-{1,2}[>x)]{1,2}\+?-?\s*\S+?\s*:\s*(.+)$/gm;
const STATE_AS = /^\s*state\s+"([^"]+)"\s+as\s+([\w-]+)/;
const STATE_KIND = /^\s*state\s+([\w-]+)\s*(\{|<<\w+>>)/;
const STATE_LABEL = /^\s*([\w-]+)\s*:(?!::)\s*(.+)$/;
const TRANSITION = /^\s*(\S+)\s*-->\s*(\S+)\s*(?::\s*(.+))?$/;

/** The states of a state diagram, by id, with the label each is shown with, and its transition labels. */
function readStates(source: string) {
  const labels = new Map<string, string>();
  const skip = new Set(["[*]"]);
  const arrows: string[] = [];
  let note = false;
  for (const raw of source.split("\n")) {
    const line = raw.replace(/:::[\w-]+/g, "");
    if (note) {
      note = !/^\s*end note\s*$/.test(line);
      continue;
    }
    if (/^\s*note\b/.test(line)) {
      note = !line.includes(":");
      continue;
    }
    const as = STATE_AS.exec(line);
    const kind = STATE_KIND.exec(line);
    const move = TRANSITION.exec(line);
    const label = STATE_LABEL.exec(line);
    // Composite states are headings, and choices, forks and joins have no name on the page.
    if (kind) skip.add(kind[1]!);
    if (as) labels.set(as[2]!, as[1]!);
    else if (move) {
      for (const id of [move[1]!, move[2]!]) if (!labels.has(id)) labels.set(id, id);
      if (move[3]) arrows.push(move[3].trim());
    } else if (label) labels.set(label[1]!, label[2]!);
  }
  for (const id of skip) labels.delete(id);
  return { labels: [...labels.values()], arrows };
}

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
  if (template === "state") {
    const { labels, arrows } = readStates(source);
    for (const label of labels) {
      const { title, detail } = splitBoxLabel(label);
      titleNote(title);
      if (detail && detail.length > rules.detail.chars) notes.push(`${where}: the detail "${detail}" is ${detail.length} characters; keep it to ${rules.detail.chars}.`);
    }
    if (labels.length > rules.maxBoxes) notes.push(`${where}: ${labels.length} states is too many for a state diagram (at most ${rules.maxBoxes}); split it or group states.`);
    for (const label of arrows) {
      if (label.length > rules.arrow.chars) notes.push(`${where}: the transition label "${label}" is ${label.length} characters; keep it to ${rules.arrow.chars}.`);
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

/**
 * Problems with the outline of a feature spec: a tab the outline does not have, or tabs out of order.
 * Research documents choose their own tabs.
 */
export function lintStructure(markdown: string): string[] {
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown)?.[1] ?? "";
  if (/^type:\s*research\s*$/m.test(front)) return [];
  const found: Record<keyof typeof SPEC_OUTLINE, string[]> = { design: [], implementation: [] };
  let part: keyof typeof SPEC_OUTLINE | null = "design";
  let fence = false;
  for (const line of markdown.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) continue;
    if (line.trim() === "<!-- implementation -->") part = "implementation";
    else if (line.trim() === "<!-- instructions -->") part = null;
    const heading = part && /^# (.+?)\s*$/.exec(line);
    if (part && heading) found[part].push(heading[1]!);
  }
  const notes: string[] = [];
  for (const part of ["design", "implementation"] as const) {
    const allowed: readonly string[] = SPEC_OUTLINE[part];
    const label = part === "design" ? "Design" : "Implementation";
    for (const title of found[part]) {
      if (!allowed.includes(title)) notes.push(`${label} has a tab "${title}". Its tabs are ${allowed.join(", ")}; move this content into one of them.`);
    }
    const known = found[part].filter((t) => allowed.includes(t));
    const ordered = [...known].sort((a, b) => allowed.indexOf(a) - allowed.indexOf(b));
    if (known.join() !== ordered.join()) notes.push(`${label} tabs are out of order. Use ${allowed.join(", ")}.`);
  }
  return notes;
}

/** Everything specline checks when a spec is saved: the outline, then the names in every diagram. */
export function lintSpec(markdown: string): string[] {
  return [...lintStructure(markdown), ...lintDiagrams(markdown)];
}
