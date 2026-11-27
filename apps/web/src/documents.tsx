import type { DocumentSummary } from "@specline/contract";
import { ago, StatusPill } from "@specline/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { call } from "./api";

export const useDocuments = () =>
  useQuery({ queryKey: ["documents"], queryFn: () => call((api) => api.documents.list()), refetchInterval: 15_000 });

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
        <span><StatusPill status={doc.status} /></span>
        <span className="cell">{doc.owner.name}</span>
        <span className="cell"><Changed doc={doc} /></span>
      </div>
    </li>
  );
}
