import { SPEC_ELEMENTS } from "@specline/contract";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "./Markdown";

const html = (source: string) => renderToStaticMarkup(<Markdown source={source} />);
const example = (id: string) => SPEC_ELEMENTS.find((e) => e.id === id)!.markdown;

describe("Markdown", () => {
  it("draws open questions without a decision column", () => {
    const out = html(example("decisions"));
    expect(out).toContain('<article class="q" data-s="open">');
    expect(out).toContain('class="qid">Q1');
    expect(out).not.toContain("<table");
  });

  it("keeps legacy questions and decisions grouped by area", () => {
    const out = html(`| # | Question | Decision | Blocks | Until answered | Status |
| --- | --- | --- | --- | --- | --- |
| Q1 | Are bills limited to selected accounts? | Undecided. | Filtering. | Bills are business-wide. | Open |

| # | Area | Question | Decision | Not chosen | Status |
| --- | --- | --- | --- | --- | --- |
| D1 | Roles | Can a business make its own roles? | Yes. | | Decided |
| D2 | Roles | Do we keep role history? | No versions. | Role versions. | Decided |`);
    expect(out).toContain('<article class="q" data-s="open">');
    expect(out).toContain('<dt data-comment-skip="true">Until answered</dt>');
    expect(out).toContain('<h3 class="q-area">Roles<span data-comment-skip="true">2</span></h3>');
    expect(out).toContain('<p class="not"><b data-comment-skip="true">Not chosen</b>Role versions.</p>');
    expect(out).not.toContain("<table");
  });

  it("draws a table with an empty first heading as before and after", () => {
    const out = html(example("compare"));
    expect(out).toContain('class="cmp-row"');
    expect(out).toContain('<div class="now">Several, each with its own accounts.</div>');
  });

  it("draws a list of bold leads as cards, numbered when the list is", () => {
    const out = html(example("cards"));
    expect(out).toContain('<div class="cards" data-cols="3"><article><h4>Granular roles</h4><p>a role holds');
    expect(out).toContain('<span class="num" data-comment-skip="true">1</span><h4>Create a role</h4>');
  });

  it("labels status words, scrolls tables and turns long grouped tables into tabs", () => {
    expect(html(example("table"))).toContain('<span class="pill" data-s="denied">Denied</span>');
    expect(html(example("table"))).toContain('<div class="table-scroll"><table>');
    const grouped = html(example("grouped-table"));
    expect(grouped).toContain('role="tablist"');
    expect(grouped).toContain(">Team and roles</button>");
  });

  it("gathers the screens under a heading into one viewer and draws other disclosures as cards", () => {
    const viewer = html(example("use-case"));
    expect(viewer).toContain(">Role permissions</button>");
    expect(viewer).toContain(">Review before saving</button>");
    expect(viewer).not.toContain("<details");
    expect(html(example("disclosure"))).toContain('<div class="aside"><h4>Every error the endpoint returns</h4>');
  });

  it("draws callouts with an icon and diagrams as diagram frames", () => {
    expect(html(example("callouts"))).toMatch(/<div class="callout" data-kind="note"><svg/);
    expect(html(example("steps-diagram"))).toContain("Drawing diagram");
  });

  it("removes scripts and event handlers from raw HTML", () => {
    const out = html('<img src="x" onerror="alert(1)"><script>alert(1)</script>');
    expect(out).not.toContain("onerror");
    expect(out).not.toContain("<script");
  });
});
