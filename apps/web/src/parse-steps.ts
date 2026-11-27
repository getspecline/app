/** One step of a ```stepper block: a `## ` heading and the Markdown under it. */
export interface Step {
  title: string;
  markdown: string;
}

/**
 * Splits a stepper block into steps at each `## ` heading. A leading "1." in the heading is dropped,
 * because the stepper numbers steps itself. Text before the first heading is ignored.
 */
export function parseSteps(source: string): Step[] {
  const steps: Step[] = [];
  let current: Step | null = null;
  let fence = false;
  for (const line of source.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const heading = !fence ? /^##\s+(?:\d+[.)]\s*)?(.+?)\s*$/.exec(line) : null;
    if (heading) {
      current = { title: heading[1]!, markdown: "" };
      steps.push(current);
    } else if (current) {
      current.markdown += `${line}\n`;
    }
  }
  return steps.map((s) => ({ ...s, markdown: s.markdown.trim() }));
}
