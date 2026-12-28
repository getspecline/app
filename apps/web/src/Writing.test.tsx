import type { WritingSession, WritingTab } from "@specline/contract";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { WritingView } from "./Writing";

vi.mock("@tanstack/react-router", () => ({
  Link: "a",
  useParams: () => ({ workspace: "demo", slug: "example" }),
  useSearch: () => ({}),
  useNavigate: () => vi.fn(),
}));
vi.mock("./DocFields", () => ({ DocFields: () => null }));

function render(tabs: WritingTab[]) {
  const now = new Date().toISOString();
  const session: WritingSession = {
    documentId: "example", rewrite: true, liveRevisionNumber: 1, frontmatter: { title: "Example" },
    tabs, previousOutline: null, step: "writing", sectionKey: null, note: "Drafting",
    agent: { id: "agent", name: "Writer" }, clientName: null, startedAt: now, activeAt: now,
    stalled: false, events: [], mayDiscard: false,
  };
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <WritingView session={session} doc={undefined} onPick={vi.fn()} onDiscarded={vi.fn()} />
    </QueryClientProvider>,
  );
}

it("shows one continuous live pass with its questions and no storage heading", () => {
  const html = render([{
    part: "design", key: "summary", title: "Summary", intent: "", kept: null,
    pass: {
      number: 1, writtenAt: new Date().toISOString(), baseline: null, baselineRevision: null,
      summary: { added: 3, changed: 0, removed: 0 },
      markdown: "## Connect\n\nSelect an account.\n\n## Open questions\n\n| # | Question | Status |\n|---|---|---|\n| Q1 | How long? | Open |",
    },
  }]);
  expect(html).toContain("Select an account.");
  expect(html).toContain("How long?");
  expect(html).toContain("1 open question");
  expect(html).not.toMatch(/>Summary<|role="tablist"/);
});

it("keeps both legacy sections even when their keys match", () => {
  const shared = { key: "behaviour", title: "Behaviour", intent: "", pass: null };
  const html = render([
    { ...shared, part: "design", kept: "First rule" },
    { ...shared, part: "implementation", kept: "Second rule" },
  ]);
  expect(html).toMatch(/design\/behaviour.*First rule.*implementation\/behaviour.*Second rule/s);
  expect(html).not.toMatch(/role="tablist"|>Design<|>Implementation</);
});
