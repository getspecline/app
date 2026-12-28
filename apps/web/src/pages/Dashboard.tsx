import type { DocumentSummary } from "@specline/contract";
import { Loading, PageHead, Problem } from "@specline/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Fragment, useState } from "react";
import { ConnectAgent } from "../ConnectAgent";
import { DocRows, useAgents, useDocuments } from "../documents";
import { useWorkspaceSlug } from "../workspace";
import { useMembership } from "./Layout";

/**
 * What waits for this person's decision, said in a sentence under the greeting: each title links to
 * its document, marked in sky so it stands out from the rest of the page.
 */
const SENTENCE_TITLES = 3;

function ReviewSentence({ docs }: { docs: ReadonlyArray<DocumentSummary> }) {
  const workspace = useWorkspaceSlug();
  if (!docs.length) return <>Nothing is waiting for your review.</>;
  // Three titles at most; the rest are counted, linking to every spec.
  const named = docs.length > SENTENCE_TITLES ? docs.slice(0, SENTENCE_TITLES) : docs;
  const more = docs.length - named.length;
  const parts = [
    ...named.map((d) => <Link key={d.id} className="review-link" to="/$workspace/specs/$slug" params={{ workspace, slug: d.slug }}>{d.title}</Link>),
    ...(more ? [<Link key="more" className="review-link" to="/$workspace/specs" params={{ workspace }}>{more} more</Link>] : []),
  ];
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={part.key}>
          {i === 0 ? null : i === parts.length - 1 ? " and " : ", "}
          {part}
        </Fragment>
      ))}
      {docs.length === 1 ? " is" : " are"} waiting for your review.
    </>
  );
}

function Section({ title, extra, children }: { title: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="dash-section" aria-label={title}>
      <h2 className="group-title">{title}{extra}</h2>
      {children}
    </section>
  );
}

const greeting = () => {
  const hour = new Date().getHours();
  return hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
};

export function Dashboard() {
  const membership = useMembership();
  const workspace = useWorkspaceSlug();
  const documents = useDocuments();
  const agents = useAgents();
  const queryClient = useQueryClient();
  // Stays up through its last step even after the agent connects (which flips everConnected), until Done.
  const [onboarding, setOnboarding] = useState<"unknown" | "show" | "hidden">("unknown");
  if (onboarding === "unknown" && agents.data) setOnboarding(agents.data.everConnected ? "hidden" : "show");

  const first = membership?.name.split(" ")[0];
  const title = `${greeting()}${first ? `, ${first}` : ""}`;
  const head = <PageHead title={title} />;
  if (documents.isLoading || agents.isLoading) return <>{head}<Loading /></>;
  if (documents.error) return <>{head}<Problem error={documents.error} /></>;
  const all = documents.data ?? [];

  const mine = all.filter((d) => d.waitingForMe);
  const progress = all.filter((d) => !d.waitingForMe && (d.activity || d.writing || d.status === "writing" || d.status === "in_progress" || d.status === "in_review"));
  const shown = new Set([...mine, ...progress].map((d) => d.id));
  const recent = all.filter((d) => !shown.has(d.id)).slice(0, 8);

  return (
    <>
      <PageHead title={title} note={all.length ? <span className="review-sentence"><ReviewSentence docs={mine} /></span> : undefined} />
      <div className="wrap dash">
        {onboarding === "show" ? (
          <ConnectAgent
            offerSkills
            onDone={() => {
              setOnboarding("hidden");
              void queryClient.invalidateQueries({ queryKey: ["agents"] });
            }}
          />
        ) : null}

        {all.length === 0 && onboarding !== "show" ? (
          <div className="dash-empty">
            <h2>No specs yet</h2>
            <p>Ask your agent to write the first one, for example: “Use specline to write a spec for &lt;your idea&gt;.” It shows up here, waiting for your review.</p>
          </div>
        ) : null}

        {all.length > 0 ? (
          <>
            <Section title="In progress">
              {progress.length ? <DocRows docs={progress} /> : <p className="empty">No spec is being written or reviewed right now.</p>}
            </Section>
            <Section title="Other recent changes" extra={<Link to="/$workspace/specs" params={{ workspace }}>All specs →</Link>}>
              {recent.length ? <DocRows docs={recent} /> : <p className="empty">Nothing else has changed recently.</p>}
            </Section>
          </>
        ) : null}
        <div className="list-end" />
      </div>
    </>
  );
}
