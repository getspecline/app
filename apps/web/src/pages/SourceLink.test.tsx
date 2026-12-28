import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SourceLink } from "./SourceLink";

const source = { repository: "https://github.com/acme/app", path: "src/a #1.ts", commit: "abcdef123456" };

it("links the filename directly to the exact file revision", () => {
  const html = renderToStaticMarkup(<SourceLink source={source} />);
  expect(html).toContain('href="https://github.com/acme/app/blob/abcdef123456/src/a%20%231.ts"');
  expect(html).toContain(">a #1.ts</span>");
  expect(html).not.toContain("k-explanation");
  expect(html.match(/href=/g)).toHaveLength(1);
});

it("keeps the original path and hash available without guessing a URL", () => {
  const html = renderToStaticMarkup(<SourceLink source={{ ...source, repository: "app" }} />);
  expect(html).toContain("a #1.ts · abcdef1");
  expect(html).toContain("app / src/a #1.ts @ abcdef123456");
  expect(html).not.toContain("href=");
});

it("resolves a legacy name using the workspace repository without changing the source", () => {
  const legacy = { ...source, repository: "app" };
  const html = renderToStaticMarkup(<SourceLink source={legacy} repositories={{ app: source.repository }} />);
  expect(html).toContain('href="https://github.com/acme/app/blob/abcdef123456/src/a%20%231.ts"');
  expect(legacy.repository).toBe("app");
});

it("shows a source explanation outside the link as plain text", () => {
  const cited = { ...source, explanation: "Checks that only <admins> can invite." };
  const html = renderToStaticMarkup(<SourceLink source={cited} />);
  expect(html).toContain('</a><div class="k-explanation">Checks that only &lt;admins&gt; can invite.</div>');
});
