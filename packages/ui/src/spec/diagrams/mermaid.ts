import type { Mermaid } from "mermaid";

let ready: Promise<Mermaid> | null = null;

/** Mermaid, loaded on first use. specline reads definitions with its parser and draws most types itself. */
export function loadMermaid(): Promise<Mermaid> {
  ready ??= import("mermaid").then(({ default: mermaid }) => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      fontFamily: '"Inter Tight", Helvetica, Arial, sans-serif',
      themeVariables: {
        background: "#ffffff",
        primaryColor: "#f3f3ef",
        primaryBorderColor: "#e2e2dc",
        primaryTextColor: "#0b0c0b",
        lineColor: "#9d9d97",
        secondaryColor: "#dbe9fb",
        tertiaryColor: "#f7f7f4",
        noteBkgColor: "#fbecb2",
        noteBorderColor: "#fbecb2",
        noteTextColor: "#5d4500",
        edgeLabelBackground: "#ffffff",
        clusterBkg: "#f7f7f4",
        clusterBorder: "#e2e2dc",
        fontSize: "14px",
      },
    });
    return mermaid;
  });
  return ready;
}

/** Parses any definition with Mermaid and returns its internal data, for specline's own renderers. */
export async function parseDiagram<Db>(source: string): Promise<Db> {
  const mermaid = await loadMermaid();
  const diagram = await mermaid.mermaidAPI.getDiagramFromText(source);
  return diagram.db as unknown as Db;
}

/** The diagram type, after an optional `---` config block and `%%` lines. */
export const kindOf = (source: string) => /^\s*(?:---[\s\S]*?---\s*)?(?:%%[^\n]*\n\s*)*(\w[\w-]*)/.exec(source)?.[1] ?? "";
