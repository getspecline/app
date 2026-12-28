import type { DocumentSummary } from "@specline/contract";
import { Loading, Problem } from "@specline/ui";
import { type ReactNode, useState } from "react";
import { DocRow, useDocuments } from "../documents";
import { documentList } from "./documentList";
import { ListSearch } from "./ListSearch";
import "./knowledge.css";
import "./specs.css";

export function Specs() {
  const documents = useDocuments();
  const all = documents.data ?? [];
  const [query, setQuery] = useState("");
  const [reviewOnly, setReviewOnly] = useState(false);
  const [closed, setClosed] = useState(new Set<string>());
  const waiting = all.filter(doc => doc.waitingForMe).length;
  const filtering = !!query.trim() || reviewOnly;
  const { matches, children, parents } = documentList(all, query, reviewOnly);
  const allOpen = parents.every(id => !closed.has(id));

  const branch = (doc: DocumentSummary): ReactNode => {
    const kids = children.get(doc.id) ?? [];
    const open = filtering || !closed.has(doc.id);
    return (
      <DocRow key={doc.id} doc={doc} detail="tree" childCount={kids.length}
        lead={kids.length > 0 && (
          <button type="button" className="k-toggle" aria-expanded={open} aria-label={doc.title} disabled={filtering}
            onClick={() => setClosed(previous => {
              const next = new Set(previous);
              if (!next.delete(doc.id)) next.add(doc.id);
              return next;
            })}>
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
              <path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.7" />
            </svg>
          </button>
        )}>
        {kids.length > 0 && (
          <div className="k-branch" data-open={open} inert={!open}>
            <ul>{kids.map(branch)}</ul>
          </div>
        )}
      </DocRow>
    );
  };

  return (
    <div className="wrap knowledge specs-list">
      <div className="page-head">
        <h1>Documents</h1>
        <p>Specifications and research, from first draft to approval.</p>
      </div>
      {documents.isLoading ? <Loading /> : documents.error ? <Problem error={documents.error} /> : !all.length ? (
        <div className="dash-empty">
          <h2>No specs yet</h2>
          <p>Ask your agent to write the first one. It shows up here and on your dashboard.</p>
        </div>
      ) : (
        <>
          <div className="specs-toolbar">
            <div className="k-tools">
              <ListSearch label="Search documents" placeholder="Find a document…" value={query} onChange={setQuery} />
              {!filtering && parents.length > 0 && (
                <button type="button" onClick={() => setClosed(new Set(allOpen ? parents : []))}>
                  {allOpen ? "Collapse all" : "Expand all"}
                </button>
              )}
            </div>
            {(waiting > 0 || reviewOnly) && (
              <button type="button" className="specs-review" aria-pressed={reviewOnly} onClick={() => setReviewOnly(!reviewOnly)}>
                Needs my review <span>{waiting}</span>
              </button>
            )}
          </div>
          {!matches.length ? (
            <div className="specs-empty" role="status">
              No matching documents.
              <button type="button" className="btn small" onClick={() => { setQuery(""); setReviewOnly(false); }}>Clear filters</button>
            </div>
          ) : (
            <div className="k-tree"><ul className="doc-rows">{children.get(null)?.map(branch)}</ul></div>
          )}
        </>
      )}
    </div>
  );
}
