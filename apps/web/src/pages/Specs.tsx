import type { DocumentSummary, Status } from "@specline/contract";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { Loading, PageHead, Problem, STATUS_LABEL, StatusPill } from "@specline/ui";
import { Changed, Row, useDocuments } from "../documents";

type View = "tree" | "status" | "recent";

function Tree({ docs }: { docs: ReadonlyArray<DocumentSummary> }) {
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const children = new Map<string | null, DocumentSummary[]>();
  for (const d of [...docs].sort((a, b) => a.title.localeCompare(b.title))) {
    children.set(d.parentId, [...(children.get(d.parentId) ?? []), d]);
  }
  const branch = (doc: DocumentSummary, depth: number): React.ReactNode => {
    const kids = children.get(doc.id) ?? [];
    const open = !closed[doc.id];
    return (
      <li key={doc.id}>
        <div className="row">
          <span className="name" style={{ paddingLeft: depth * 24 }}>
            {kids.length ? (
              <button className="twist" aria-label={`Show or hide documents under ${doc.title}`} onClick={() => setClosed({ ...closed, [doc.id]: open })}>
                {open ? "▾" : "▸"}
              </button>
            ) : (
              <span className="twist" />
            )}
            <Link to="/specs/$slug" params={{ slug: doc.slug }}>{doc.title}</Link>
            {doc.type === "research" ? <span className="kind">Research</span> : null}
            <small>{doc.summary}</small>
          </span>
          <span><StatusPill status={doc.status} /></span>
          <span className="cell">{doc.owner.name}</span>
          <span className="cell"><Changed doc={doc} /></span>
        </div>
        {kids.length && open ? <ul>{kids.map((k) => branch(k, depth + 1))}</ul> : null}
      </li>
    );
  };
  return (
    <>
      <div className="cols"><span>Document</span><span>Status</span><span>Owner</span><span>Last change</span></div>
      <ul className="rows">{(children.get(null) ?? []).map((d) => branch(d, 0))}</ul>
    </>
  );
}

function Group({ title, docs }: { title: string; docs: ReadonlyArray<DocumentSummary> }) {
  if (!docs.length) return null;
  return (
    <>
      <h2 className="group-title">{title} <span>{docs.length}</span></h2>
      <ul className="rows">{docs.map((d) => <Row key={d.id} doc={d} />)}</ul>
    </>
  );
}

export function Specs() {
  const { view = "tree" } = useSearch({ from: "/app/specs" }) as { view?: View };
  const navigate = useNavigate();
  const documents = useDocuments();
  if (documents.isLoading) return <Loading />;
  if (documents.error) return <Problem error={documents.error} />;
  const all = documents.data ?? [];

  const seg = (value: View, label: string) => (
    <button aria-pressed={view === value} onClick={() => navigate({ to: "/specs", search: { view: value } })}>{label}</button>
  );
  const statuses: Status[] = ["in_review", "in_progress", "draft", "approved", "rejected"];

  return (
    <>
      <PageHead
        title="Specs"
        note={`${all.length} document${all.length === 1 ? "" : "s"}`}
        tools={<div className="seg" role="group" aria-label="Arrange documents">{seg("tree", "Tree")}{seg("status", "By status")}{seg("recent", "Recent")}</div>}
      />
      <div className="wrap">
        {all.length === 0 ? <p className="empty">No documents yet. Ask an agent to write the first spec over MCP.</p> : null}
        {all.length && view === "tree" ? <Tree docs={all} /> : null}
        {view === "status" ? statuses.map((s) => <Group key={s} title={STATUS_LABEL[s]} docs={all.filter((d) => d.status === s)} />) : null}
        {view === "recent" ? <Group title="Newest change first" docs={all} /> : null}
        <div className="list-end" />
      </div>
    </>
  );
}
