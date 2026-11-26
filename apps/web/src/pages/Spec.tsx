import type { DocumentView, Part } from "@specline/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { call } from "../api";
import { Markdown } from "../Markdown";
import { ago, Loading, PageHead, Problem, StatusTag } from "../ui";
import { useDocuments } from "./Dashboard";

interface OpenQuestion {
  section: string;
  sectionTitle: string;
  number: string;
  question: string;
}

const cells = (line: string) =>
  line.trim().startsWith("|") ? line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim()) : null;
const plain = (markdown: string) => markdown.replace(/\*\*|__|`|\[([^\]]*)\]\([^)]*\)/g, "$1").trim();

/** The Open rows of every questions-and-decisions table (a table with Question and Status columns) in the parts people review. */
export function openQuestions(sections: DocumentView["sections"]): OpenQuestion[] {
  const found: OpenQuestion[] = [];
  for (const section of sections.filter((s) => s.part !== "handoff")) {
    const lines = section.markdown.split("\n");
    lines.forEach((line, i) => {
      const header = cells(line)?.map((c) => plain(c).toLowerCase());
      const question = header?.indexOf("question") ?? -1;
      const status = header?.indexOf("status") ?? -1;
      if (!header || question < 0 || status < 0) return;
      const number = header.indexOf("#");
      for (let j = i + 2; j < lines.length; j++) {
        const row = cells(lines[j]!);
        if (!row) break;
        if (plain(row[status] ?? "") === "Open") {
          found.push({ section: section.key, sectionTitle: section.title, number: number >= 0 ? plain(row[number] ?? "") : "", question: plain(row[question] ?? "") });
        }
      }
    });
  }
  return found;
}

interface SpecSearch {
  part?: Part;
  section?: string;
  revision?: string;
}

function Review({ view }: { view: DocumentView }) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const decide = useMutation({
    mutationFn: (payload: { decision: "approved" | "changes_requested"; reason?: string }) =>
      call((api) => api.documents.decide({ params: { id: view.document.id }, payload })),
    onSuccess: () => queryClient.invalidateQueries(),
  });

  return (
    <div className="review-box">
      <p>
        <b>Revision {view.revision.number} is waiting for your review.</b> You review the Product and Implementation parts; the agent handoff is not part of the review.
      </p>
      {asking ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            decide.mutate({ decision: "changes_requested", reason });
          }}
        >
          <textarea className="input" required rows={3} placeholder="What needs to change?" value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="actions">
            <button className="btn primary" type="submit" disabled={decide.isPending}>Request changes</button>
            <button className="btn" type="button" onClick={() => setAsking(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="actions">
          <button className="btn primary" disabled={decide.isPending} onClick={() => decide.mutate({ decision: "approved" })}>Approve</button>
          <button className="btn" onClick={() => setAsking(true)}>Request changes</button>
        </div>
      )}
      {decide.error ? <p className="error-text">{decide.error.message}</p> : null}
    </div>
  );
}

function About({ view }: { view: DocumentView }) {
  const d = view.document;
  return (
    <section className="about" id="about" aria-label="About this spec">
      <h2>About this spec</h2>
      <div className="about-grid">
        <div>
          <h3>Document</h3>
          <ul>
            <li><span>Owner</span><span>{d.owner.name}</span></li>
            <li><span>Showing</span><span>Revision {view.revision.number}, {view.revision.state.replace("_", " ")}</span></li>
            <li><span>Approved</span><span>{view.approvedRevisionNumber ? `Revision ${view.approvedRevisionNumber}` : "Not yet"}</span></li>
            <li><span>Type</span><span>{d.type === "research" ? "Research" : "Spec"}</span></li>
          </ul>
        </div>
        <div>
          <h3>Reviewers of revision {view.revision.number}</h3>
          <ul>
            {view.reviews.length ? (
              view.reviews.map((r) => (
                <li key={r.reviewer.id}>
                  <span>{r.reviewer.name}</span>
                  <span>{r.decision === "pending" ? "Not yet reviewed" : r.decision === "approved" ? "Approved" : `Changes requested: ${r.reason}`}</span>
                </li>
              ))
            ) : (
              <li><span>Nobody asked yet</span><span /></li>
            )}
          </ul>
        </div>
        <div>
          <h3>Revisions</h3>
          <ul>
            {view.revisions.map((r) => (
              <li key={r.id} className={r.number === view.revision.number ? "now" : undefined}>
                <span>
                  <Link to="/specs/$slug" params={{ slug: d.slug }} search={{ revision: String(r.number) }}>{r.number}, {r.state.replace("_", " ")}</Link>
                </span>
                <span>{r.author.name}{r.viaAgent ? `, via ${r.clientName ?? "agent"}` : ""}, {ago(r.createdAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="about-actions">
        <a
          className="btn"
          download={`${d.slug}.md`}
          href={`data:text/markdown;charset=utf-8,${encodeURIComponent(view.source)}`}
        >
          Download Markdown
        </a>
      </div>
    </section>
  );
}

export function Spec() {
  const { slug } = useParams({ from: "/app/specs/$slug" });
  const search = useSearch({ from: "/app/specs/$slug" }) as SpecSearch;
  const navigate = useNavigate();
  const documents = useDocuments();
  const summary = documents.data?.find((d) => d.slug === slug);
  // A document in review shows the revision under review; otherwise the approved one.
  const revision = search.revision ?? (summary?.status === "in_review" ? "latest" : undefined);
  const view = useQuery({
    queryKey: ["document", slug, revision ?? "default"],
    queryFn: () => call((api) => api.documents.get({ params: { id: slug }, query: { revision } })),
    enabled: !documents.isLoading,
  });

  if (documents.isLoading || view.isLoading) return <Loading />;
  if (view.error) return <Problem error={view.error} />;
  const v = view.data!;
  const part: Part = search.part ?? "product";
  const sections = v.sections.filter((s) => s.part === part);
  const has = (p: Part) => v.sections.some((s) => s.part === p);
  const current = sections.find((s) => s.key === search.section) ?? sections[0];
  const go = (next: SpecSearch) => navigate({ to: "/specs/$slug", params: { slug }, search: { ...search, ...next } });
  const open = openQuestions(v.sections);

  return (
    <>
      <PageHead
        crumbs={<><Link to="/specs">Specs</Link>{v.document.path.map((p) => <span key={p}> / {p}</span>)}</>}
        title={<>{v.document.title} <StatusTag status={v.document.status} /></>}
        tools={<a className="btn" href="#about">About this spec</a>}
      />

      <nav className="tabs-bar" aria-label="Sections">
        <div className="wrap">
          <div className="seg" role="group" aria-label="Who the spec is written for">
            <button aria-pressed={part === "product"} onClick={() => go({ part: "product", section: undefined })}>Product</button>
            <button aria-pressed={part === "implementation"} disabled={!has("implementation")} onClick={() => go({ part: "implementation", section: undefined })}>Implementation</button>
            <button aria-pressed={part === "handoff"} disabled={!has("handoff")} onClick={() => go({ part: "handoff", section: undefined })}>Agent handoff</button>
          </div>
          <div className="tabs" role="tablist">
            {sections.map((s) => {
              const count = open.filter((q) => q.section === s.key && s.part !== "handoff").length;
              return (
                <button key={s.key} role="tab" aria-selected={s.key === current?.key} onClick={() => go({ section: s.key })}>
                  {s.title}
                  {count ? <span className="count" title={`${count} open question${count === 1 ? "" : "s"}`}>{count}</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      <div className="wrap sheet">
        <main className={part === "handoff" ? "handoff" : undefined}>
          {v.revision.number !== (v.approvedRevisionNumber ?? v.revision.number) ? (
            <p className="for-agent">You are looking at revision {v.revision.number}. The approved revision is {v.approvedRevisionNumber}.</p>
          ) : null}
          {part !== "handoff" && v.document.waitingForMe && v.document.status === "in_review" && v.revision.state === "proposed" ? <Review view={v} /> : null}
          {part === "handoff" ? <p className="for-agent">Detail for the agent that builds this. It is not part of the review; reviewers approve the Product and Implementation parts.</p> : null}
          {current ? (
            <section>
              <h2>{current.title}</h2>
              {open.some((q) => q.section === current.key) ? (
                <p className="open-note">
                  {open.filter((q) => q.section === current.key).length} open: {open.filter((q) => q.section === current.key).map((q) => q.number || q.question).join(", ")}. Open questions keep this
                  spec from being ready to build.
                </p>
              ) : null}
              <Markdown source={current.markdown} />
            </section>
          ) : (
            <p className="empty">This part has no sections.</p>
          )}
        </main>
        <About view={v} />
      </div>
    </>
  );
}
