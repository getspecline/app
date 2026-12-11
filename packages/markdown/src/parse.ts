import { toString } from "mdast-util-to-string";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { parse as parseYaml } from "yaml";

/** Design and Implementation are read and reviewed by people; Instructions are detail for whoever builds it. */
export type Part = "design" | "implementation" | "instructions";
export const PARTS: readonly Part[] = ["design", "implementation", "instructions"];

export interface Section {
  part: Part;
  /** Stable name used in URLs, comments and MCP calls. */
  key: string;
  title: string;
  /** Order within its part, from 0. */
  position: number;
  /** The section's Markdown without its heading. */
  markdown: string;
}

export interface SpecFile {
  frontmatter: Record<string, unknown>;
  sections: Section[];
}

export class SpecFileError extends Error {}

export const IMPLEMENTATION_MARKER = "<!-- implementation -->";
export const INSTRUCTIONS_MARKER = "<!-- instructions -->";
/** The marker older revisions used for the instructions part. Still read, never written. */
const LEGACY_INSTRUCTIONS_MARKER = "<!-- agent-handoff -->";
const MARKERS: Record<string, Part> = {
  [IMPLEMENTATION_MARKER]: "implementation",
  [INSTRUCTIONS_MARKER]: "instructions",
  [LEGACY_INSTRUCTIONS_MARKER]: "instructions",
};
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export function parseSpecFile(source: string): SpecFile {
  const match = FRONTMATTER.exec(source);
  const frontmatter = match ? ((parseYaml(match[1] ?? "") as Record<string, unknown> | null) ?? {}) : {};
  const body = match ? source.slice(match[0].length) : source;

  const sections: Section[] = [];
  let part: Part = "design";
  let open: { part: Part; title: string; start: number } | null = null;
  /** Where text that belongs to no section would start: the top of the file, or just after the marker. */
  let from = 0;

  const close = (end: number) => {
    if (!open) {
      if (body.slice(from, end).trim()) throw new SpecFileError("There is text that is not inside a section. Start each section with a top-level heading.");
      return;
    }
    const key = slug(open.title);
    if (sections.some((s) => s.part === open!.part && s.key === key)) {
      throw new SpecFileError(`Two sections are called "${open.title}".`);
    }
    sections.push({
      part: open.part,
      key,
      title: open.title,
      position: sections.filter((s) => s.part === open!.part).length,
      markdown: body.slice(open.start, end).trim(),
    });
    open = null;
  };

  for (const node of unified().use(remarkParse).parse(body).children) {
    const start = node.position!.start.offset!;
    const marker = node.type === "html" ? MARKERS[node.value.trim()] : undefined;
    if (marker) {
      if (PARTS.indexOf(marker) <= PARTS.indexOf(part)) {
        throw new SpecFileError(`The part markers are out of order. Use ${IMPLEMENTATION_MARKER} before ${INSTRUCTIONS_MARKER}, each once.`);
      }
      close(start);
      part = marker;
      from = node.position!.end.offset!;
    } else if (part === "instructions") {
      // The instructions are one Markdown document for agents: their headings do not split them.
      continue;
    } else if (node.type === "heading" && node.depth === 1) {
      close(start);
      open = { part, title: toString(node), start: node.position!.end.offset! };
    }
  }
  if (part === "instructions") {
    const markdown = body.slice(from).trim();
    if (markdown) sections.push({ part, key: "instructions", title: "Instructions", position: 0, markdown });
  } else {
    close(body.length);
  }

  if (sections.length === 0) throw new SpecFileError("The file has no sections. Start each section with a top-level heading.");
  return { frontmatter, sections };
}

/** The key a section with this heading gets. */
export const sectionKey = (title: string) => slug(title);

function slug(title: string): string {
  return title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}