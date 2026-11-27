/**
 * Diagram templates: one place for how big things are and how long names may be, shared by the web
 * renderer, the checks run when a spec is saved, and the agent guide. Change a number here to retune
 * every diagram; a workspace setting can override these later.
 */

export interface TemplateRules {
  /** What the template is for, as told to agents. */
  purpose: string;
  /** Longest box title, in characters, and in words. */
  title: { chars: number; words: number };
  /** Longest detail line under a title. */
  detail: { chars: number };
  /** Longest arrow label. */
  arrow: { chars: number };
  /** Most boxes before the diagram stops being readable. */
  maxBoxes: number;
  /** How the template names things, as told to agents. */
  naming: string;
}

export const DIAGRAM_TEMPLATES = {
  steps: {
    purpose: "A short linear process: one row of numbered steps.",
    title: { chars: 20, words: 3 },
    detail: { chars: 44 },
    arrow: { chars: 16 },
    maxBoxes: 7,
    naming: 'Number each step and start its title with a verb: "1. Initiate: exact permission on the funding account".',
  },
  system: {
    purpose: "Architecture: apps and areas as groups, components as boxes, and which calls which.",
    title: { chars: 26, words: 4 },
    detail: { chars: 34 },
    arrow: { chars: 28 },
    maxBoxes: 20,
    naming: 'Title a box with the component\'s name, not a sentence ("Team service", "BusinessAccess check"); put its path or role after a middle dot ("Team service · modules/customer_team").',
  },
  sequence: {
    purpose: "A flow over time between participants.",
    title: { chars: 22, words: 3 },
    detail: { chars: 0 },
    arrow: { chars: 56 },
    maxBoxes: 8,
    naming: "Name participants in one to three words; keep each message to one short line.",
  },
  data: {
    purpose: "Tables and how they reference each other.",
    title: { chars: 48, words: 1 },
    detail: { chars: 0 },
    arrow: { chars: 32 },
    maxBoxes: 20,
    naming: "Use the real table and column names.",
  },
} as const satisfies Record<string, TemplateRules>;

export type DiagramTemplate = keyof typeof DIAGRAM_TEMPLATES;

/** Sizes the web renderer uses for each template: every box in a diagram is the same size. */
export const DIAGRAM_SIZES = {
  steps: { width: 184, height: 118, gap: 44, minWidth: 150 },
  system: { width: 216, height: 70, layerGap: 64, nodeGap: 20 },
  data: { width: 330, row: 26, head: 42 },
  sequence: { minColumn: 132, maxColumn: 240, stepMs: 420 },
} as const;

/** The template a definition asks for with a `%% template: <name>` line, if any. */
export const declaredTemplate = (source: string): DiagramTemplate | null => {
  const match = /^\s*%%\s*template\s*:\s*(\w+)/m.exec(source);
  const name = match?.[1] as DiagramTemplate | undefined;
  return name && name in DIAGRAM_TEMPLATES ? name : null;
};

/** Splits a box label the way the renderer shows it: optional step number, a title, a detail line. */
export const splitBoxLabel = (raw: string) => {
  const text = raw.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").trim();
  const numbered = /^(\d+)\.\s*([^:\n]+):\s*([\s\S]*)$/.exec(text);
  if (numbered) return { step: numbered[1]!, title: numbered[2]!.trim(), detail: numbered[3]!.trim() || null };
  const [first, ...rest] = text.split("\n");
  if (rest.length) return { step: null, title: first!.trim(), detail: rest.join(" ").trim() };
  const dot = text.indexOf(" · ");
  if (dot > 0) return { step: null, title: text.slice(0, dot).trim(), detail: text.slice(dot + 3).trim() };
  return { step: null, title: text, detail: null };
};
