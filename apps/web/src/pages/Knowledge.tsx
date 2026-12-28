import type { KnowledgeView } from "@specline/contract";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { DISCOVERY_ARCHIVE, discoveryInstall } from "../agents";
import { copyText, CopyField, Loading, Markdown, Problem, Select } from "@specline/ui";
import { call } from "../api";
import { useWorkspaceSlug } from "../workspace";
import { SourceLink } from "./SourceLink";
import { KnowledgeTree, useKnowledgeList } from "./KnowledgeTree";
import { knowledgeTree } from "./treeModel";
import { Chapters, ChapterJump, numberFor } from "./Chapters";

const keyFor = (n: number) => "KN-" + String(n).padStart(3, "0");


export function Knowledge() {
  const workspace = useWorkspaceSlug();
  const list = useKnowledgeList();
  const [filter, setFilter] = useState("");
  if (list.error) return <Problem error={list.error} />;
  if (!list.data) return <Loading />;
  return (
    <div className="wrap knowledge">
      <div className="page-head">
        <h1>Knowledge</h1>
        <p>How your product works, with references to the code behind it.</p>
      </div>
      {list.data.length > 0 && <KnowledgeTree items={list.data} filter={filter} onFilter={setFilter} />}
      <details open={!list.data.length}>
        <summary>Install the Discovery skill</summary>
        <p>
          Use <b>specline-discover</b> to map product modules and workflows from local code and tests. Install it once for all your projects.
        </p>
        <div className="k-install">
          <a className="btn small fill" href={"/" + DISCOVERY_ARCHIVE} download>
            Download skill ↓
          </a>
          <span>Unzip into your agent’s skills directory.</span>
        </div>
        <details>
          <summary>Install through your agent instead</summary>
          <CopyField text={discoveryInstall(window.location.origin)} label="Copy installation instructions" />
        </details>
        <p>
          In your repository, ask your{" "}
          <Link to="/$workspace/agents" params={{ workspace }}>
            connected agent
          </Link>{" "}
          to use <b>specline-discover</b> for a feature, a module or the whole product in <b>{workspace}</b>. Discovery reuses existing entries and illustrates complex flows with diagrams.
        </p>
      </details>
    </div>
  );
}

export function KnowledgeReader() {
  const { workspace, slug } = useParams({ from: "/$workspace/knowledge/$slug" });
  const query = useQuery({
    queryKey: ["knowledge", workspace, slug],
    queryFn: () => call(api => api.documents.knowledgeGet({ params: { slug } })),
    placeholderData: keepPreviousData,
  });
  const doc = query.data;
  if (query.error) return <Problem error={query.error} />;
  if (!doc) return <Loading />;
  return <Reader doc={doc} pending={query.isPlaceholderData} refresh={query.refetch} />;
}

function Reader({ doc, pending, refresh }: { doc: KnowledgeView; pending: boolean; refresh: () => Promise<unknown> }) {
  const { workspace, slug } = useParams({ from: "/$workspace/knowledge/$slug" });
  const list = useKnowledgeList();
  const tree = knowledgeTree(list.data ?? []);
  const related = tree.related(doc.slug);
  const directory = useRef<HTMLDivElement>(null);
  const lastTop = useRef<number | null>(null);
  useLayoutEffect(() => {
    const node = directory.current;
    if (!node) return;
    const top = node.offsetTop;
    const delta = (lastTop.current ?? top) - top;
    lastTop.current = top;
    if (!delta || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const motion = node.animate([{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }],
      { duration: 300, easing: "cubic-bezier(.2,.75,.2,1)" });
    return () => motion.cancel();
  }, [doc.slug]);
  const [revision, setRevision] = useState(0);
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState(doc.slug);
  if (shown !== doc.slug) {
    setShown(doc.slug);
    setRevision(0);
    setActive(0);
  }
  const flag = useMutation({
    mutationFn: (payload: { revision: number; warningId: string }) =>
      call(api => api.documents.knowledgeFlagRegression({ params: { slug }, payload })),
    onSuccess: refresh,
  });
  const verify = useMutation({
    mutationFn: (payload: { revision: number; blockId: string; verified: boolean }) =>
      call((api) => api.documents.knowledgeVerify({ params: { slug }, payload })),
    onSuccess: refresh,
  });

  useEffect(() => {
    if (pending) return;
    const followLink = () => {
      const anchor = window.location.hash.slice(1);
      if (anchor.startsWith("k-")) document.getElementById(anchor)?.scrollIntoView({ block: "start" });
    };
    followLink();
    window.addEventListener("hashchange", followLink);
    return () => window.removeEventListener("hashchange", followLink);
  }, [pending, slug]);
  const index = Math.max(
    0,
    doc.revisions.findIndex((r) => r.revision === revision),
  );
  const current = doc.revisions[index]!;
  const blocks = current.content.blocks;
  const previous = doc.revisions[index + 1]?.content.blocks;
  const removed = previous?.filter((p) => !blocks.some((b) => b.id === p.id));
  const jump = (i: number) => {
    const section = document.getElementById("k-" + blocks[i]?.id);
    const body = section?.closest(".k-body");
    if (section && body) body.scrollBy({ top: section.getBoundingClientRect().top - body.getBoundingClientRect().top });
  };
  return (
    <div className="wrap knowledge">
      <div className="k-layout">
        <nav aria-label="Knowledge">
          <Chapters key={doc.slug} label="In this entry" blocks={blocks} active={active} jump={jump} pending={pending} revision={current.revision} />
          <div ref={directory}>
            <strong>Knowledge</strong>
            {list.data && <KnowledgeTree items={list.data} current={slug} />}
          </div>
        </nav>
        <ChapterJump blocks={blocks} active={active} jump={jump} pending={pending} />
        <main
          key={doc.slug}
          className="k-body"
          aria-busy={pending}
          inert={pending}
          onScroll={(e) => {
            const el = e.currentTarget;
            let i = 0;
            el.querySelectorAll(".k-section").forEach((section, j) => {
              if (section.getBoundingClientRect().top <= el.getBoundingClientRect().top + 42) i = j;
            });
            setActive(i);
          }}
        >
          <article>
            <div className="k-crumbs">
              <Link to="/$workspace/knowledge" params={{ workspace }}>Knowledge</Link>
              {tree.ancestors(doc.slug).map(parent => (
                <Link key={parent.slug} to="/$workspace/knowledge/$slug" params={{ workspace, slug: parent.slug }}>
                  {parent.title}
                </Link>
              ))}
            </div>
            <h1>{current.content.title}</h1>
            <div className="k-meta">
              <Select
                small
                label="Revision history"
                value={String(current.revision)}
                shown={index ? "Revision " + current.revision + " · Historical" : "Revision " + current.revision + " · Latest"}
                options={doc.revisions.map((r) => ({
                  value: String(r.revision),
                  label: "Revision " + r.revision + (r.revision === doc.latest ? " · Latest" : ""),
                  hint: r.by + " · " + new Date(r.at).toLocaleDateString(),
                }))}
                onChange={(value) => {
                  setRevision(Number(value) === doc.latest ? 0 : Number(value));
                  setActive(0);
                  document.querySelector(".k-body")?.scrollTo(0, 0);
                }}
              />

              <small>
                {keyFor(doc.number)} · {current.content.kind} · {current.by} ·{" "}
                {index ? new Date(current.at).toLocaleDateString() : doc.verified.length + " of " + blocks.length + " verified"}
              </small>
            </div>
            {!!related.length && (
              <div className="k-related">
                <small>Related</small>
                {related.map(item => (
                  <Link key={item.slug} to="/$workspace/knowledge/$slug" params={{ workspace, slug: item.slug }}>{item.title}</Link>
                ))}
              </div>
            )}
            {removed?.map((b) => (
              <details key={b.id}>
                <summary>Removed · {b.title}</summary>
                <Markdown source={b.content} />
              </details>
            ))}
            {blocks.map((b, i) => {
              const old = previous?.find((p) => p.id === b.id);
              const changed = old && JSON.stringify(old) !== JSON.stringify(b);
              const verified = !index && doc.verified.find((v) => v.blockId === b.id);
              return (
                <section className="k-section" key={b.id} id={"k-" + b.id}>
                  <div className="k-heading">
                    <h2>
                      <small>{numberFor(i)}</small>
                      {b.title}
                    </h2>
                    <Evidence
                      key={current.revision}
                      title={b.title}
                      status={index ? "historical" : verified ? "verified" : "unverified"}
                    >
                      <div className="k-evidence-title">
                        <strong>{b.sources.length ? "Sources" : "No sources"}</strong>
                        {b.evidence === "inferred" && <small>Inferred</small>}
                        {changed ? <mark>Updated</mark> : previous && !old ? <mark>Added</mark> : null}
                      </div>
                      {b.sources.map((source, j) => {
                        const check = !index && doc.checks.find(c => c.blockId === b.id && c.sourceIndex === j);
                        return (
                          <div key={j}>
                            <SourceLink source={source} repositories={doc.repositories} />
                            {check && (
                              <div className="k-check">
                                <small>Checked {new Date(check.checkedAt).toLocaleDateString()} · {check.commit.slice(0, 7)}</small>
                                {(check.path !== source.path || check.commit !== source.commit) && (
                                  <SourceLink source={check} repositories={doc.repositories} />
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {changed && (
                        <div className="k-old">
                          <b>Previous · {old.title}</b>
                          <Markdown source={old.content} />
                          {old.sources.map((source, j) => <SourceLink key={j} source={source} repositories={doc.repositories} />)}
                        </div>
                      )}
                      {verify.error && verify.variables?.blockId === b.id && <Problem error={verify.error} inline />}
                      {!index && (
                        <div className="k-actions">
                          <CopyBlockLink id={b.id} />
                          {verified && <span>Verified by {verified.name}</span>}
                          {(!verified || verified.mine) && (
                            <button
                              className={verified ? "btn small" : "btn small fill"}
                              disabled={verify.isPending || flag.isPending}
                              onClick={() => verify.mutate({ revision: current.revision, blockId: b.id, verified: !verified })}
                            >
                              {verified ? "Unverify" : "Verify"}
                            </button>
                          )}
                        </div>
                      )}
                    </Evidence>
                  </div>
                  {!index && doc.warnings.filter(w => w.blockId === b.id).map(w => {
                    const prior = doc.revisions.find(r => r.revision === w.verifiedRevision)?.content.blocks.find(v => v.id === b.id);
                    return (
                      <details key={w.id} className="k-drift">
                        <summary>
                          {w.status === "possible_regression" ? "Possible regression" : "Previously verified behavior changed"}
                          <small> · Revision {w.changedRevision}</small>
                        </summary>
                        <p>{w.reason}</p>
                        {prior && (
                          <div className="k-old">
                            <b>Verified in revision {w.verifiedRevision}</b>
                            <Markdown source={prior.content} />
                            {prior.sources.map((s, j) => <SourceLink key={j} source={s} repositories={doc.repositories} />)}
                          </div>
                        )}
                        <div className="k-meta">
                          <button className="btn small" disabled={verify.isPending || flag.isPending}
                            onClick={() => verify.mutate({ revision: current.revision, blockId: b.id, verified: true })}>
                            Verify current behavior
                          </button>
                          {w.status === "changed" && (
                            <button className="btn small" disabled={verify.isPending || flag.isPending}
                              onClick={() => flag.mutate({ revision: current.revision, warningId: w.id })}>
                              Flag possible regression
                            </button>
                          )}
                        </div>
                        {flag.error && flag.variables?.warningId === w.id && <Problem error={flag.error} inline />}
                        {verify.error && verify.variables?.blockId === b.id && <Problem error={verify.error} inline />}
                      </details>
                    );
                  })}
                  <Markdown source={b.content} />
                </section>
              );
            })}
          </article>
        </main>
      </div>
    </div>
  );
}

function Evidence({ title, status, children }: {
  title: string;
  status: "historical" | "verified" | "unverified";
  children: ReactNode;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const pinned = useRef(false);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  return (
    <div
      className="k-evidence"
      onPointerEnter={(event) => {
        window.clearTimeout(closeTimer.current);
        if (event.pointerType === "mouse") panel.current?.showPopover();
      }}
      onPointerLeave={() => {
        closeTimer.current = window.setTimeout(() => {
          if (!pinned.current && !panel.current?.matches(":focus-within")) panel.current?.hidePopover();
        }, 200);
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) panel.current?.hidePopover();
      }}
    >
      <button
        type="button"
        className="k-status"
        data-status={status}
        aria-label={title + " · " + status + " · Evidence and sources"}
        aria-haspopup="dialog"
        popoverTarget={id}
        onClick={(event) => {
          // A click keeps a hover preview open. Subsequent clicks toggle it normally.
          if (!pinned.current && panel.current?.matches(":popover-open")) event.preventDefault();
          pinned.current = true;
        }}
      >
        <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9.5" />
          <path d={status === "verified" ? "M7.5 12l3 3 6-6" : status === "historical" ? "M12 8h.01M12 11v5" : "M9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 13.5M12 17h.01"} />
        </svg>
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="dialog"
        tabIndex={-1}
        aria-label={"Evidence for " + title}
        className="k-panel"
        onBeforeToggle={(event) => {
          if (event.newState === "closed") pinned.current = false;
        }}
      >
        {children}
      </div>
    </div>
  );
}

function CopyBlockLink({ id }: { id: string }) {
  const [result, setResult] = useState("");
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setResult(""), 1800);
    return () => window.clearTimeout(timer);
  }, [result]);
  const label = result || "Copy link";
  return (
    <button
      type="button"
      className="copy-button"
      data-copied={result === "Copied" || undefined}
      title={label}
      aria-label={label}
      onClick={async () => {
        const url = new URL(window.location.href);
        url.hash = "k-" + id;
        setResult(await copyText(url.href) ? "Copied" : "Copy failed");
      }}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={result === "Copied" ? "M3 8l3 3 7-7" : result ? "M4 4l8 8M12 4l-8 8" : "M6 10l4-4M7 5l2-2a3 3 0 0 1 4 4l-2 2M9 11l-2 2a3 3 0 0 1-4-4l2-2"} />
      </svg>
    </button>
  );
}
