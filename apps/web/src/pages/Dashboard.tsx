import type { DocumentSummary } from "@specline/contract";
import { CommentCount, DocKindBadge, Loading, PageHead, Problem } from "@specline/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { ConnectAgent } from "../ConnectAgent";
import { Changed, DocMarks, DocRows, Owner, useAgents, useDocuments } from "../documents";
import { useWorkspaceSlug } from "../workspace";
import { useMembership } from "./Layout";

/** A spec waiting for this person's decision: one row of the review queue, opening it. */
function ReviewRow({ doc }: { doc: DocumentSummary }) {
  const workspace = useWorkspaceSlug();
  return (
    <li>
      <Link className="review-row" to="/$workspace/specs/$slug" params={{ workspace, slug: doc.slug }}>
        <DocKindBadge kind={doc.type} />
        <span className="review-row-main">
          <span className="review-row-title"><b>{doc.title}</b><DocMarks doc={doc} /></span>
          <small>{[doc.path.join(" / "), doc.summary].filter(Boolean).join(" · ")}</small>
        </span>
        <span className="review-row-meta">
          <Owner person={doc.owner} size={22} />
          <span className="review-row-when"><Changed doc={doc} /></span>
          <CommentCount count={doc.openThreads} />
        </span>
        <span className="review-row-go" aria-hidden="true">Review</span>
      </Link>
    </li>
  );
}

function Section({ title, count, extra, children }: { title: string; count?: number; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="dash-section" aria-label={title}>
      <h2 className="group-title">{title}{count ? <span className="group-count">{count}</span> : null}{extra}</h2>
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
  const head = <PageHead title={`${greeting()}${first ? `, ${first}` : ""}`} />;
  if (documents.isLoading || agents.isLoading) return <>{head}<Loading /></>;
  if (documents.error) return <>{head}<Problem error={documents.error} /></>;
  const all = documents.data ?? [];

  const mine = all.filter((d) => d.waitingForMe);
  const progress = all.filter((d) => !d.waitingForMe && (d.activity || d.status === "in_progress" || d.status === "in_review"));
  const shown = new Set([...mine, ...progress].map((d) => d.id));
  const recent = all.filter((d) => !shown.has(d.id)).slice(0, 8);

  return (
    <>
      {head}
      <div className="wrap dash">
        {onboarding === "show" ? (
          <ConnectAgent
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
            <Section title="Waiting for your review" count={mine.length}>
              {mine.length ? <ul className="review-queue">{mine.map((d) => <ReviewRow key={d.id} doc={d} />)}</ul> : <p className="empty">Nothing is waiting for you.</p>}
            </Section>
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
