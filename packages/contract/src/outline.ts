/** Storage headings accepted for backwards compatibility. New specs use design/Summary only. */
export const SPEC_OUTLINE = {
  design: ["Summary", "Behaviour", "Decisions", "Requirements", "Use Cases"],
  implementation: ["Architecture", "Data", "Behaviour", "Edge Cases", "Security"],
} as const;
