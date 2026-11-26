import type { DocumentSummary } from "@specline/contract";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { call } from "../api";
import { Loading, PageHead, Problem, Row } from "../ui";
import { Onboarding } from "./Agents";

export const useDocuments = () =>
  useQuery({ queryKey: ["documents"], queryFn: () => call((api) => api.documents.list()), refetchInterval: 15_000 });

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
