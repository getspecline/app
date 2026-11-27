/**
 * The outline every feature spec follows: three parts, and in the two reviewed parts a fixed set of
 * tabs in a fixed order. Each tab is a top-level `#` heading. Shared by the agent guide and the checks
 * run when a spec is saved.
 */
export const SPEC_OUTLINE = {
  design: ["Summary", "Behaviour", "Decisions", "Requirements", "Use Cases"],
  implementation: ["Architecture", "Data", "Behaviour", "Edge Cases", "Security"],
} as const;

/** What belongs in each tab, as told to agents. */
export const TAB_PURPOSE: Record<string, string> = {
  "design/Summary":
    "What the feature does, as one concept diagram; why, as a before-and-after table; the expected outcomes and what is not in this spec, each as cards.",
  "design/Behaviour":
    "What people can do, as numbered cards; where the feature starts and stops, as a steps diagram; a worked example as a table with Allowed / Denied cells; what a person sees in each state.",
  "design/Decisions":
    "Every question and decision as one questions-and-decisions table: open ones first (with Blocks and Until answered), decided ones after (with Area and Not chosen).",
  "design/Requirements":
    "One requirements table: Area, #, Requirement, Accepted when. Each requirement matches an acceptance test in the Instructions.",
  "design/Use Cases":
    "One `##` heading per use case, then a line with the change and the route (``Changed · `/route` ``), a sentence, a few bullets and the screenshots. Extra states go in disclosures under the same heading.",
  "implementation/Architecture":
    "One system diagram of everything the feature touches, what each new part answers, and a What changes where table.",
  "implementation/Data":
    "A data diagram of every table the feature touches, the rules as cards, and the columns as one table whose first column is the table name.",
  "implementation/Behaviour": "One sequence diagram per main flow, each under its own heading with one sentence of context. Include a refused request.",
  "implementation/Edge Cases": "One table: Case, Result (a status word such as Denied, Rejected, Kept), What happens.",
  "implementation/Security": "Cards: what the backend enforces, what stays hidden, what is audited.",
};
