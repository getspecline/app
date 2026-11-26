import type { DocumentSummary, Status } from "@specline/contract";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

export const STATUS_LABEL: Record<Status, string> = {
  draft: "Draft",
  in_progress: "In progress",
  in_review: "In review",
  approved: "Approved",
  rejected: "Rejected",
};
const STATUS_ATTR: Record<Status, string> = { draft: "draft", in_progress: "progress", in_review: "review", approved: "approved", rejected: "rejected" };

export function StatusTag({ status }: { status: Status }) {
  return <span className="st" data-s={STATUS_ATTR[status]}>{STATUS_LABEL[status]}</span>;
}

export function ago(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function Changed({ doc }: { doc: DocumentSummary }) {
  if (doc.activity) return <span className="live">Agent: {doc.activity}</span>;
  return <>{ago(doc.changedAt)}{doc.changedViaAgent ? ", via agent" : ""}</>;
}

/** One document as a row that stands alone: shows where it sits in the tree. */
export function Row({ doc }: { doc: DocumentSummary }) {
  return (
    <li>
      <div className="row">
        <span className="name">
          <Link to="/specs/$slug" params={{ slug: doc.slug }}>{doc.title}</Link>
          {doc.type === "research" ? <span className="kind">Research</span> : null}
          <small>{doc.path.length ? doc.path.join(" / ") : "Top of the tree"}</small>
        </span>
        <span><StatusTag status={doc.status} /></span>
        <span className="cell">{doc.owner.name}</span>
        <span className="cell"><Changed doc={doc} /></span>
      </div>
    </li>
  );
}

export function PageHead({ title, crumbs, tools, note }: { title: ReactNode; crumbs?: ReactNode; tools?: ReactNode; note?: ReactNode }) {
  return (
    <div className="wrap page-head">
      {crumbs ? <div className="crumbs">{crumbs}</div> : null}
      <div className="page-title">
        <h1>{title}</h1>
        {tools ? <div className="tools">{tools}</div> : null}
      </div>
      {note ? <p>{note}</p> : null}
    </div>
  );
}

export function Loading() {
  return <div className="wrap"><p className="empty">Loading…</p></div>;
}

export function Problem({ error }: { error: unknown }) {
  return <div className="wrap"><p className="empty">{error instanceof Error ? error.message : String(error)}</p></div>;
}
