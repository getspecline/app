import { stringify } from "yaml";
import { IMPLEMENTATION_MARKER, INSTRUCTIONS_MARKER, PARTS, type Part, type SpecFile } from "./parse";

const MARKER: Record<Part, string | null> = { design: null, implementation: IMPLEMENTATION_MARKER, instructions: INSTRUCTIONS_MARKER };

/** Writes a parsed spec back to one Markdown file: frontmatter, then each part's sections after its marker. */
export function buildSpecFile({ frontmatter, sections }: SpecFile): string {
  const ordered = [...sections].sort((a, b) => PARTS.indexOf(a.part) - PARTS.indexOf(b.part) || a.position - b.position);
  const blocks: string[] = [];

  if (Object.keys(frontmatter).length > 0) blocks.push(`---\n${stringify(frontmatter).trimEnd()}\n---`);

  let current: Part = "design";
  for (const section of ordered) {
    if (section.part !== current) {
      current = section.part;
      const marker = MARKER[current];
      if (marker) blocks.push(marker);
    }
    blocks.push(section.markdown ? `# ${section.title}\n\n${section.markdown}` : `# ${section.title}`);
  }

  return `${blocks.join("\n\n")}\n`;
}
