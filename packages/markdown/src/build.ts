import { stringify } from "yaml";
import { HANDOFF_MARKER, type Part, type SpecFile } from "./parse";

const PART_ORDER: Record<Part, number> = { readable: 0, handoff: 1 };

/** Writes a parsed spec back to one Markdown file: frontmatter, readable sections, marker, handoff sections. */
export function buildSpecFile({ frontmatter, sections }: SpecFile): string {
  const ordered = [...sections].sort((a, b) => PART_ORDER[a.part] - PART_ORDER[b.part] || a.position - b.position);
  const blocks: string[] = [];

  if (Object.keys(frontmatter).length > 0) blocks.push(`---\n${stringify(frontmatter).trimEnd()}\n---`);

  let handoffStarted = false;
  for (const section of ordered) {
    if (section.part === "handoff" && !handoffStarted) {
      blocks.push(HANDOFF_MARKER);
      handoffStarted = true;
    }
    blocks.push(section.markdown ? `# ${section.title}\n\n${section.markdown}` : `# ${section.title}`);
  }

  return `${blocks.join("\n\n")}\n`;
}
