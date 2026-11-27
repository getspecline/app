import type { DocumentSummary } from "@specline/contract";
import { Loading, PageHead, Problem } from "@specline/ui";
import { Link } from "@tanstack/react-router";
import { Row, useDocuments } from "../documents";
import { Onboarding } from "./Agents";

function List({ title, docs, empty, extra }: { title: string; docs: ReadonlyArray<DocumentSummary>; empty: string; extra?: React.ReactNode }) {
  return (
    <>
      <h2 className="group-title">{title} {extra ?? <span>{docs.length}</span>}</h2>
      {docs.length ? <ul className="rows">{docs.map((d) => <Row key={d.id} doc={d} />)}</ul> : <p className="empty">{empty}</p>}
    </>
  );
}

export function Dashboard() {
  const documents = useDocuments();
  if (documents.isLoading) return <Loading />;
  if (documents.error) return <Problem error={documents.error} />;
  const all = documents.data ?? [];

  if (all.length === 0) {
    return (
      <>
        <PageHead title="Dashboard" note="No specs yet. Connect your agent and it will write the first one." />
        <div className="wrap">
          <Onboarding />
          <div className="list-end" />
        </div>
      </>
    );
  }

  const mine = all.filter((d) => d.waitingForMe);
  const progress = all.filter((d) => !d.waitingForMe && (d.activity || d.status === "in_progress" || d.status === "in_review"));
  const shown = new Set([...mine, ...progress].map((d) => d.id));
  const recent = all.filter((d) => !shown.has(d.id)).slice(0, 6);

  return (
    <>
      <PageHead title="Dashboard" />
      <div className="wrap">
        <List title="Waiting for your review" docs={mine} empty="Nothing is waiting for you." />
        <List title="In progress" docs={progress} empty="No spec is being written or reviewed right now." />
        <List
          title="Other recent changes"
          docs={recent}
          empty="Nothing else has changed recently."
          extra={<Link to="/specs">All specs</Link>}
        />
        <div className="list-end" />
      </div>
    </>
  );
}
