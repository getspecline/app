import { AGENT_GUIDE } from "@specline/contract";
import { DocKindBadge, Markdown, PageHead, Showcase, StatusPill, Tabs } from "@specline/ui";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useWorkspaceSlug } from "../workspace";

export type HelpTopic = "how" | "elements" | "agents";
const TOPICS: ReadonlyArray<{ key: HelpTopic; label: string }> = [
  { key: "how", label: "How it works" },
  { key: "elements", label: "Spec elements" },
  { key: "agents", label: "What agents are told" },
];

export const helpSearch = (search: Record<string, unknown>): { topic?: HelpTopic } =>
  TOPICS.some((t) => t.key === search.topic) ? { topic: search.topic as HelpTopic } : {};

const FLOW = [
  { title: "Connect your agent", text: "Add specline to Claude Code, Codex, Cursor or another agent once. It works as you, marked “via agent”." },
  { title: "It writes the spec", text: "Ask it to specify a feature or research a question. The draft lands here, organised under its parent." },
  { title: "You review", text: "Read the Design and Implementation parts, comment on a passage, a section or the whole spec, and request changes." },
  { title: "Approve", text: "Only people approve. The approved revision is what builders, people and agents, work from." },
];

const PARTS = [
  { name: "Design", text: "What people can do and see, in plain language. The whole team reviews it." },
  { name: "Implementation", text: "The shape of the change, diagrams first. Engineers review it." },
  { name: "Instructions", text: "The detailed prompt for the agent that builds it. Not reviewed; regenerated from the other two." },
];

const STATUSES = [
  { status: "draft", text: "Being written, not asked for review yet." },
  { status: "in_progress", text: "Being reworked: changes were requested, it was taken out of review, or it was reopened." },
  { status: "in_review", text: "Waiting for the reviewers' decision." },
  { status: "approved", text: "Decided. The approved revision is the source of truth." },
  { status: "rejected", text: "Not going ahead. Someone can reopen it." },
] as const;

function HowItWorks() {
  return (
    <div className="help-how">
      <ol className="help-flow">
        {FLOW.map((step, i) => (
          <li key={step.title}>
            <span className="help-num">{i + 1}</span>
            <h3>{step.title}</h3>
            <p>{step.text}</p>
          </li>
        ))}
      </ol>

      <h2 className="group-title">Two kinds of document</h2>
      <div className="help-kinds">
        <section>
          <DocKindBadge kind="spec" label />
          <p>A feature to build, in three parts. Reviewed and approved before anyone builds it.</p>
        </section>
        <section data-kind="research">
          <DocKindBadge kind="research" label />
          <p>What was found out: interviews, competitors, options. A Design part only, so the team can decide from it.</p>
        </section>
      </div>

      <h2 className="group-title">The parts of a spec</h2>
      <dl className="facts">
        {PARTS.map((p) => (
          <div key={p.name}>
            <dt>{p.name}</dt>
            <dd>{p.text}</dd>
          </div>
        ))}
      </dl>

      <h2 className="group-title">Statuses</h2>
      <dl className="facts help-statuses">
        {STATUSES.map((s) => (
          <div key={s.status}>
            <dt><StatusPill status={s.status} /></dt>
            <dd>{s.text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** How specline works, every element a spec can contain, and the guide agents are given. From the account menu. */
export function Help() {
  const workspace = useWorkspaceSlug();
  const navigate = useNavigate();
  const { topic = "how" } = useSearch({ from: "/$workspace/help" });
  return (
    <>
      <PageHead title="Help" note="How specline works, what a spec can contain, and what your agent is told." />
      <div className="wrap help-tabs">
        <Tabs label="Help topics" items={TOPICS} selected={topic} onSelect={(key) => void navigate({ to: "/$workspace/help", params: { workspace }, search: { topic: key as HelpTopic }, replace: true, resetScroll: false })} />
      </div>
      {topic === "elements" ? (
        <Showcase />
      ) : (
        <div className="wrap">
          {topic === "agents" ? (
            <div className="help-guide">
              <p className="quiet">specline gives this guide to every agent that connects, so specs come out the same whoever writes them.</p>
              <Markdown source={AGENT_GUIDE} />
            </div>
          ) : (
            <HowItWorks />
          )}
          <div className="list-end" />
        </div>
      )}
    </>
  );
}
