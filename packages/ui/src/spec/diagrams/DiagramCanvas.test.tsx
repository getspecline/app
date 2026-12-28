import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DiagramCanvas } from "./DiagramCanvas";

it.each(["Schema", "Sequence", "State", "System", "Concept", "Steps", "Diagram"])(
  "keeps %s accessible and its controls outside comment quotes", (label) => {
    const html = renderToStaticMarkup(
      <DiagramCanvas label={label} legend="Changed">
        <div>accounts</div>
      </DiagramCanvas>,
    );
    expect(html).toContain("data-comment-skip");
    expect(html).toContain('tabindex="0"');
    expect(html).not.toContain('role="img"');
    for (const control of ["Zoom in", "Zoom out", "Actual size", `Fit ${label.toLowerCase()}`, "Full screen"]) {
      expect(html).toContain('aria-label="' + control + '"');
    }
    expect(html.match(/>accounts</g)).toHaveLength(1);
  });
