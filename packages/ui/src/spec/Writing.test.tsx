import type { WritingPass, WritingTab } from "@specline/contract";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { markWords, PassView, tabMark } from "./Writing";

const pass = (markdown: string, baseline: string | null, summary = { added: 0, changed: 0, removed: 0 }): WritingPass => ({
  number: baseline === null ? 1 : 2,
  markdown,
  writtenAt: new Date().toISOString(),
  summary,
  baseline,
  baselineRevision: null,
});
const tab = (key: string, p: WritingPass | null, removed?: boolean): WritingTab => ({ part: "design", key, title: key, intent: "", pass: p, kept: null, ...(removed ? { removed } : {}) });

describe("markWords", () => {
  it("wraps inserted and deleted words and keeps the rest as it was", () => {
    expect(markWords("Transfers above a limit wait.", "Transfers above the limit wait for approval.")).toBe(
      "Transfers above <del>a</del><ins>the</ins> limit <del>wait.</del><ins>wait for approval.</ins>",
    );
  });

  it("leaves table pipes and list markers outside the tags", () => {
    const out = markWords("| D2 | No |", "| D2 | Yes, labels |");
    expect(out).toContain("| D2 | ");
    expect(out).not.toMatch(/<(ins|del)>[^<]*\|/);
    expect(markWords("- one", "- one\n- two")).toContain("\n- <ins>two</ins>");
  });
});

describe("tabMark", () => {
  it("marks planned, new, changed, removed and moved tabs", () => {
    const outline = [tab("a", null), tab("b", null)];
    expect(tabMark(tab("a", null), null, outline)).toBe("planned");
    expect(tabMark(tab("a", pass("x", null)), null, outline)).toBe("new");
    expect(tabMark(tab("a", pass("y", "x", { added: 0, changed: 1, removed: 0 })), null, outline)).toBe("changed");
    expect(tabMark(tab("a", pass("x", "x"), true), null, outline)).toBe("removed");
    expect(tabMark(tab("a", pass("x", "x")), [tab("a", null), tab("b", null)], [tab("b", null), tab("a", null)])).toBe("moved");
    expect(tabMark(tab("a", pass("x", "x")), null, outline)).toBeUndefined();
    expect(tabMark({ ...tab("a", null), kept: "Unchanged." }, null, outline)).toBeUndefined();
  });
});

describe("PassView", () => {
  it("marks added, changed and removed blocks, and shows the plain text when marks are off", () => {
    const p = pass("Intro, reworded here.\n\n- new list", "Intro, worded here.\n\n| a |\n| - |\n| 1 |");
    const out = renderToStaticMarkup(<PassView pass={p} marks />);
    expect(out).toContain('data-c="changed"');
    expect(out).toContain('data-c="added"');
    expect(out).toContain('data-c="removed"');
    expect(out).toContain("<ins>reworded</ins>");
    expect(renderToStaticMarkup(<PassView pass={p} marks={false} />)).not.toContain("data-c");
  });
});
