import { useEffect, useId, useRef, useState } from "react";

/** Styles for the classes specs use to mark what a feature adds, changes or leaves to another feature. */
const CLASSES = {
  light: [
    "classDef new fill:#e8f5ec,stroke:#1f7a45,color:#123d24",
    "classDef changed fill:#fdf3dc,stroke:#a8701a,color:#4a3208",
    "classDef separate fill:#f4f4f4,stroke:#9a9a9a,stroke-dasharray:5 4,color:#555",
    "classDef unchanged fill:#ffffff,stroke:#c9c9c9,color:#171717",
  ],
  dark: [
    "classDef new fill:#13301f,stroke:#4fb27a,color:#d6f3e1",
    "classDef changed fill:#3a2c10,stroke:#d6a03c,color:#f6e5c2",
    "classDef separate fill:#1d1d1d,stroke:#707070,stroke-dasharray:5 4,color:#bdbdbd",
    "classDef unchanged fill:#171717,stroke:#3a3a3a,color:#ededed",
  ],
};

/** Fills for sequence-diagram boxes, chosen by the box label's first word: `box New: BusinessAccess`. */
const BOXES = {
  light: { New: "rgba(31,122,69,0.07)", Changed: "rgba(168,112,26,0.07)", Separate: "rgba(120,120,120,0.06)", Unchanged: "rgba(0,0,0,0.02)" },
  dark: { New: "rgba(79,178,122,0.08)", Changed: "rgba(214,160,60,0.06)", Separate: "rgba(160,160,160,0.05)", Unchanged: "rgba(255,255,255,0.02)" },
};

/** The diagram type, after an optional `---` config block. */
export const kindOf = (source: string) => /^\s*(?:---[\s\S]*?---\s*)?(?:%%[^\n]*\n\s*)*(\w[\w-]*)/.exec(source)?.[1] ?? "";

/**
 * Adds specline's marking to a definition so authors never write colours: the new / changed /
 * separate / unchanged classes for flowcharts and data models, and box fills for sequence diagrams.
 */
export function prepare(source: string, mode: "light" | "dark"): string {
  const kind = kindOf(source);
  if (kind === "flowchart" || kind === "graph" || kind === "erDiagram") return `${source}\n${CLASSES[mode].join("\n")}`;
  if (kind === "sequenceDiagram") {
    return source.replace(/^(\s*)box\s+(New|Changed|Separate|Unchanged)\b/gm, (_, indent: string, word: keyof (typeof BOXES)["light"]) => `${indent}box ${BOXES[mode][word]} ${word}`);
  }
  return source;
}

let ready: Promise<typeof import("mermaid").default> | null = null;
let scheme: "light" | "dark" | null = null;

const load = (mode: "light" | "dark") => {
  if (!ready || scheme !== mode) {
    scheme = mode;
    ready = Promise.all([import("mermaid"), import("@mermaid-js/layout-elk")]).then(([{ default: mermaid }, { default: elk }]) => {
      const dark = mode === "dark";
      // ELK lays out large architecture diagrams with straight, right-angled lines; "neo" is Mermaid's cleaner look.
      mermaid.registerLayoutLoaders(elk);
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "base",
        look: "neo",
        layout: "elk",
        elk: { mergeEdges: true, nodePlacementStrategy: "NETWORK_SIMPLEX" },
        fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif",
        themeVariables: {
          darkMode: dark,
          background: dark ? "#0e0e0e" : "#ffffff",
          primaryColor: dark ? "#171717" : "#ffffff",
          primaryBorderColor: dark ? "#3a3a3a" : "#c9c9c9",
          primaryTextColor: dark ? "#ededed" : "#171717",
          lineColor: dark ? "#8a8a8a" : "#6b6b6b",
          secondaryColor: dark ? "#1d1d1d" : "#f4f4f4",
          tertiaryColor: dark ? "#141414" : "#fafafa",
          noteBkgColor: dark ? "#3a2c10" : "#fdf3dc",
          noteBorderColor: dark ? "#d6a03c" : "#a8701a",
          noteTextColor: dark ? "#f6e5c2" : "#4a3208",
          edgeLabelBackground: dark ? "#141414" : "#ffffff",
          clusterBkg: dark ? "#121212" : "#fafafa",
          clusterBorder: dark ? "#2e2e2e" : "#e0e0e0",
          actorBkg: dark ? "#171717" : "#ffffff",
          actorBorder: dark ? "#3a3a3a" : "#c9c9c9",
          fontSize: "14px",
        },
      });
      return mermaid;
    });
  }
  return ready;
};

/** Reads a flowchart definition with Mermaid's own parser, so specs keep plain Mermaid syntax. */
export async function parseFlowchart(source: string) {
  const mode = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  const mermaid = await load(mode);
  const diagram = await mermaid.mermaidAPI.getDiagramFromText(source);
  const db = diagram.db as unknown as {
    getVertices(): Map<string, { id: string; text?: string; classes: string[]; type?: string }>;
    getEdges(): { start: string; end: string; text: string; stroke?: string }[];
    getSubGraphs(): { id: string; title: string; nodes: string[] }[];
    getDirection(): string | undefined;
  };
  return { direction: db.getDirection(), vertices: [...db.getVertices().values()], edges: db.getEdges(), subGraphs: db.getSubGraphs() };
}

/** Parses any definition with Mermaid and returns its internal data, for specline's own renderers. */
export async function parseDiagram<Db>(source: string): Promise<Db> {
  const mode = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  const mermaid = await load(mode);
  const diagram = await mermaid.mermaidAPI.getDiagramFromText(source);
  return diagram.db as unknown as Db;
}

/** Draws a ```mermaid block. On a syntax error it shows the source and the error instead of nothing. */
export function Mermaid({ source }: { source: string }) {
  const id = `m${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const box = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const mode = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    const text = prepare(source, mode);
    load(mode)
      .then((mermaid) => mermaid.render(id, text))
      .then(({ svg }) => {
        if (!cancelled && box.current) {
          box.current.innerHTML = svg;
          // Draw at natural size so labels stay readable; a diagram wider than the page scrolls sideways.
          const drawn = box.current.querySelector("svg");
          const width = drawn?.viewBox.baseVal.width;
          if (drawn && width) {
            drawn.style.maxWidth = "none";
            drawn.style.width = `${width}px`;
          }
          setError(null);
        }
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, [id, source]);

  if (error) {
    return (
      <div className="diagram-error">
        <p>This diagram has an error: {error.split("\n")[0]}</p>
        <pre>{source}</pre>
      </div>
    );
  }
  return <div className="diagram" ref={box} role="img" aria-label="Diagram" />;
}
