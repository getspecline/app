/** One Open row of a questions-and-decisions table. */
export interface OpenQuestion {
  /** The key of the section (tab) that holds it. */
  section: string;
  number: string;
  question: string;
}

interface SectionLike {
  part: string;
  key: string;
  markdown: string;
}

const cells = (line: string) =>
  line.trim().startsWith("|") ? line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim()) : null;
const plain = (markdown: string) => markdown.replace(/\*\*|__|`|\[([^\]]*)\]\([^)]*\)/g, "$1").trim();

/** The Open rows of every questions-and-decisions table (a table with Question and Status columns) in the parts people review. */
export function openQuestions(sections: ReadonlyArray<SectionLike>): OpenQuestion[] {
  const found: OpenQuestion[] = [];
  for (const section of sections.filter((s) => s.part !== "instructions")) {
    const lines = section.markdown.split("\n");
    let fence = false;
    lines.forEach((line, i) => {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      const header = fence ? null : cells(line)?.map((c) => plain(c).toLowerCase());
      const question = header?.indexOf("question") ?? -1;
      const status = header?.indexOf("status") ?? -1;
      if (!header || question < 0 || status < 0) return;
      const number = header.indexOf("#");
      for (let j = i + 2; j < lines.length; j++) {
        const row = cells(lines[j]!);
        if (!row) break;
        if (plain(row[status] ?? "") === "Open") {
          found.push({ section: section.key, number: number >= 0 ? plain(row[number] ?? "") : "", question: plain(row[question] ?? "") });
        }
      }
    });
  }
  return found;
}
