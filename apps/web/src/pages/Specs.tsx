import type { DocumentSummary, Status } from "@specline/contract";
import { Loading, PageHead, Problem, Segmented, STATUS_LABEL } from "@specline/ui";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { DocRow, DocRows, useDocuments } from "../documents";
import { useWorkspaceSlug } from "../workspace";

type View = "tree" | "status" | "recent";
const VIEWS: ReadonlyArray<{ value: View; label: string }> = [
  { value: "tree", label: "Tree" },
  { value: "status", label: "By status" },
  { value: "recent", label: "Recent" },
];

const Columns = () => (
  <div className="doc-cols" aria-hidden="true"><span>Document</span><span>Status</span><span>Owner</span><span>Last change</span><span /></div>
);

function Tree({ docs }: { docs: ReadonlyArray<DocumentSummary> }) {
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const children = new Map<string | null, DocumentSummary[]>();
  const ids = new Set(docs.map((d) => d.id));
  for (const d of [...docs].sort((a, b) => a.title.localeCompare(b.title))) {
    // A document whose parent is not in the list still shows, at the top.
    const parent = d.parentId && ids.has(d.parentId) ? d.parentId : null;
    children.set(parent, [...(children.get(parent) ?? []), d]);
  }
  // Without any nesting there is nothing to open or close, so no column for the toggles either.
  const nested = [...children.keys()].some((k) => k !== null);
  const toggle = (id: string) => {
    const next = new Set(closed);
    if (!next.delete(id)) next.add(id);
    setClosed(next);
  };
  const branch = (doc: DocumentSummary, depth: number): React.ReactNode => {
    const kids = children.get(doc.id) ?? [];
    const open = !closed.has(doc.id);
    return (
      <DocRow
        key={doc.id}
        doc={doc}
        detail="summary"
        depth={depth}
        lead={
          kids.length ? (
            <button type="button" className="twist" aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} ${kids.length} document${kids.length === 1 ? "" : "s"} under ${doc.title}`} onClick={() => toggle(doc.id)}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4" /></svg>
            </button>
          ) : nested ? (
            <span className="twist" aria-hidden="true" />
          ) : null
        }
      >
        {kids.length && open ? <ul className="doc-branch">{kids.map((k) => branch(k, depth + 1))}</ul> : null}
      </DocRow>
    );
  };
  return <ul className="doc-rows">{(children.get(null) ?? []).map((d) => branch(d, 0))}</ul>;
}

const STATUSES: Status[] = ["writing", "in_review", "in_progress", "draft", "approved", "rejected"];

export function Specs() {
  const search = useSearch({ strict: false }) as { view?: string };
  const view: View = VIEWS.some((v) => v.value === search.view) ? (search.view as View) : "tree";
  const navigate = useNavigate();
  const workspace = useWorkspaceSlug();
  const documents = useDocuments();
  const all = documents.data ?? [];

  const head = (
    <PageHead
      title="Documents"
      tools={<Segmented label="Arrange documents" options={VIEWS} value={view} onChange={(v) => void navigate({ to: "/$workspace/specs", params: { workspace }, search: v === "tree" ? {} : { view: v }, replace: true })} />}
    />
  );
  if (documents.isLoading) return <>{head}<Loading /></>;
  if (documents.error) return <>{head}<Problem error={documents.error} /></>;

  return (
    <>
      {head}
      <div className="wrap">
        {all.length === 0 ? (
          <div className="dash-empty">
            <h2>No specs yet</h2>
            <p>Ask your agent to write the first one. It shows up here and on your dashboard.</p>
          </div>
        ) : (
          <>
            {view !== "status" ? <Columns /> : null}
            {view === "tree" ? <Tree docs={all} /> : null}
            {view === "recent" ? <DocRows docs={[...all].sort((a, b) => b.changedAt.localeCompare(a.changedAt))} /> : null}
            {view === "status"
              ? STATUSES.map((s) => {
                  const docs = all.filter((d) => d.status === s);
                  return docs.length ? (
                    <section key={s} className="status-group" aria-label={STATUS_LABEL[s]}>
                      <h2 className="group-title status-title" data-s={s}>{STATUS_LABEL[s]}</h2>
                      <DocRows docs={docs} />
                    </section>
                  ) : null;
                })
              : null}
          </>
        )}
        <div className="list-end" />
      </div>
    </>
  );
}
