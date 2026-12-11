import { type CommentThread, type DocumentView, mentionsAsText, type Part } from "@specline/contract";
import { ago, CommentTools, Commentable, InstructionsView, Loading, MentionPeople, openQuestions, PartsRow, Problem, RejectDialog, RequestReviewDialog, ReviewBanner, RewriteBar, SectionTabs, SectionView, SpecFooter, SpecHero, type SpecMove, StatusMenu, STATUS_LABEL } from "@specline/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { call } from "../api";
import { useCommentActions, usePeople, useThreads } from "../comments";
import { DocFields } from "../DocFields";
import { useDocuments, useTeam } from "../documents";
import { useWorkspaceSlug } from "../workspace";
import { useWriting, WritingView } from "../Writing";
import { useMembership } from "./Layout";

interface SpecSearch {
  part?: Part;
  section?: string;
  revision?: string;
  /** The focused comment thread, so a link can point at one. */
  thread?: string;
  /** "changes": show the rewrite an agent is writing instead of the live revision. */
  writing?: string;
}

const PART_LABEL: Record<Part, string> = { design: "Design", implementation: "Implementation", instructions: "Instructions" };
const STATE_LABEL = { draft: "draft", proposed: "in review", approved: "approved", changes_requested: "changes requested", rejected: "rejected" } as const;

function Review({ view, parts, threads, threadLink }: { view: DocumentView; parts: ReadonlyArray<Part>; threads: ReadonlyArray<CommentThread>; threadLink: (id: string, children: ReactNode) => ReactNode }) {
  const queryClient = useQueryClient();
  const me = useMembership();
  const decide = useMutation({
    mutationFn: (payload: { decision: "approved" | "changes_requested"; reason?: string }) =>
      call((api) => api.documents.decide({ params: { id: view.document.id }, payload })),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const asked = view.document.reviewers.filter((r) => r.decision !== null);
  const approved = asked.filter((r) => r.decision === "approved").length;
  const others = asked.filter((r) => r.decision === "pending" && r.id !== me?.memberId).length;
  const note = `${parts.includes("implementation")
    ? `You review Design and Implementation${parts.includes("instructions") ? "; the Instructions go to the agent as written" : ""}.`
    : "You review this document."}${asked.length > 1 ? ` ${approved} of ${asked.length} reviewers approved; everyone has to.` : ""}`;
  const open = threads.filter((t) => !t.resolved);
  // The reviewer's own open threads on this revision (not their agent's): what requesting changes sends back.
  const mine = open
    .filter((t) => t.revisionNumber === view.revision.number && t.comments[0]?.mine && !t.comments[0].viaAgent && t.part !== null)
    .map((t) => ({ id: t.id, where: `${PART_LABEL[t.part!]} · ${t.sectionTitle ?? t.section}`, text: t.comments[0]!.deleted ? "Comment deleted" : mentionsAsText(t.comments[0]!.body, t.comments[0]!.mentions) }));
  return (
    <ReviewBanner
      revision={view.revision.number}
      note={note}
      waitingOn={others}
      busy={decide.isPending}
      error={decide.error?.message}
      openThreads={open.length}
      myThreads={mine}
      threadLink={threadLink}
      onApprove={() => decide.mutate({ decision: "approved" })}
      onRequestChanges={(reason) => decide.mutate({ decision: "changes_requested", ...(reason ? { reason } : {}) })}
    />
  );
}

/** The status pill, a menu for whoever may change the spec's state, with the dialogs its moves open. */
function Status({ view }: { view: DocumentView }) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<"request_review" | "reject" | null>(null);
  const team = useTeam(asking === "request_review");
  const id = view.document.id;
  // Refetch whatever happened: after a refusal the page may be showing a state that is gone.
  const settled = { onSettled: () => queryClient.invalidateQueries() };
  const request = useMutation({
    mutationFn: (reviewers: string[]) => call((api) => api.documents.requestReview({ params: { id }, payload: { reviewers } })),
    onSuccess: () => setAsking(null),
    ...settled,
  });
  const move = useMutation({
    mutationFn: (payload: { move: "withdraw" | "reject" | "reopen"; reason?: string }) => call((api) => api.documents.move({ params: { id }, payload })),
    onSuccess: () => setAsking(null),
    ...settled,
  });
  const close = () => {
    request.reset();
    move.reset();
    setAsking(null);
  };
  const onMove = (m: SpecMove) => {
    move.reset();
    if (m === "request_review" || m === "reject") setAsking(m);
    else move.mutate({ move: m });
  };
  return (
    <>
      <StatusMenu
        status={view.document.status}
        title={`Revision ${view.revision.number}: ${STATUS_LABEL[view.document.status].toLowerCase()}`}
        moves={view.moves}
        onMove={onMove}
      />
      {asking === null && move.error ? <p className="error-text" role="alert">{move.error.message}</p> : null}
      {asking === "request_review" ? (
        <RequestReviewDialog people={team.data ?? []} initial={view.document.reviewers.map((r) => r.id)} busy={request.isPending} error={request.error?.message ?? team.error?.message} onClose={close} onSubmit={(reviewers) => request.mutate(reviewers)} />
      ) : null}
      {asking === "reject" ? (
        <RejectDialog proposal={view.approvedRevisionNumber !== null ? view.revision.number : undefined} busy={move.isPending} error={move.error?.message} onClose={close} onSubmit={(reason) => move.mutate({ move: "reject", ...(reason ? { reason } : {}) })} />
      ) : null}
    </>
  );
}

/** Revisions and who reviewed the one shown, opened from the footer. */
function About({ view }: { view: DocumentView }) {
  const workspace = useWorkspaceSlug();
  return (
    <section className="wrap about" id="about" aria-label="About this spec">
      <h2>Revisions</h2>
      <div className="table-scroll">
        <table>
          <thead><tr><th>Revision</th><th>State</th><th>By</th><th>When</th></tr></thead>
          <tbody>
            {view.revisions.map((r) => (
              <tr key={r.id} aria-current={r.number === view.revision.number ? "true" : undefined}>
                <td><Link to="/$workspace/specs/$slug" params={{ workspace, slug: view.document.slug }} search={{ revision: String(r.number) }}>{r.number}</Link></td>
                <td>{STATE_LABEL[r.state]}</td>
                <td>{r.author.name}{r.viaAgent ? `, via ${r.clientName ?? "agent"}` : ""}</td>
                <td>{ago(r.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {view.reviews.length ? (
        <>
          <h2>Reviews of revision {view.revision.number}</h2>
          <div className="table-scroll">
            <table>
              <tbody>
                {view.reviews.map((r) => (
                  <tr key={r.reviewer.id}>
                    <td>{r.reviewer.name}</td>
                    <td>{r.decision === "pending" ? "Not reviewed yet" : r.decision === "approved" ? "Approved" : `Changes requested${r.reason ? `: ${r.reason}` : ""}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  );
}

/** A tab's content with its comments; new threads go to `section` of the revision being read. */
function Comments({ documentId, revision, part, section, threads, focused, onFocus, children }: { documentId: string; revision: number; part: Part; section: string; threads: ReadonlyArray<CommentThread>; focused?: string; onFocus: (id: string | undefined) => void; children: ReactNode }) {
  const actions = useCommentActions(documentId, revision, part, section);
  return <Commentable threads={threads} focused={focused} onFocus={onFocus} actions={actions}>{children}</Commentable>;
}

interface Enter {
  /** "part/section" it was picked for. */
  to: string;
  how: "forward" | "backward" | "fade";
}

export function Spec() {
  const { workspace, slug } = useParams({ from: "/$workspace/specs/$slug" });
  const search = useSearch({ from: "/$workspace/specs/$slug" }) as SpecSearch;
  const navigate = useNavigate();
  const [about, setAbout] = useState(false);
  // How the content of the tab or part just picked comes in; links and first loads just show it.
  const [enter, setEnter] = useState<Enter | null>(null);
  const documents = useDocuments();
  const summary = documents.data?.find((d) => d.slug === slug);
  const writing = useWriting(slug);
  // A spec an agent is writing for the first time has no revision to read yet: only its session.
  const newSpec = summary?.status === "writing" || (writing.data ? !writing.data.rewrite : false);
  // A document in review shows the revision under review; otherwise the approved one.
  const revision = search.revision ?? (summary?.status === "in_review" ? "latest" : undefined);
  const view = useQuery({
    queryKey: ["document", slug, revision ?? "default"],
    queryFn: () => call((api) => api.documents.get({ params: { id: slug }, query: { revision } })),
    enabled: !documents.isLoading && !newSpec,
    // A state change can switch which revision is asked for; keep showing this spec meanwhile.
    placeholderData: (previous) => (previous?.document.slug === slug ? previous : undefined),
  });
  const threadsQuery = useThreads(view.data?.document.id, view.data?.revision.number);
  const people = usePeople();

  // A link to a thread opens the part and tab it is on.
  useEffect(() => {
    const thread = search.thread ? threadsQuery.data?.find((t) => t.id === search.thread) : undefined;
    // A general thread shows on every tab, so it needs no navigating.
    if (!thread?.part) return;
    const keys = view.data?.sections.filter((s) => s.part === thread.part).map((s) => s.key) ?? [];
    if (!keys.length) return;
    const section = thread.part === "instructions" ? search.section : thread.section && keys.includes(thread.section) ? thread.section : keys[0];
    if (search.part !== thread.part || search.section !== section) {
      void navigate({ to: "/$workspace/specs/$slug", params: { workspace, slug }, search: { ...search, part: thread.part, section }, replace: true, resetScroll: false });
    }
  }, [search, threadsQuery.data, view.data, navigate, workspace, slug]);

  // Another tab or part keeps the tabs where they are: when the page is scrolled past them, the new
  // content starts right under them, instead of the page jumping back to the top.
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = main.current;
    if (!el) return;
    const bar = el.previousElementSibling;
    const under = bar instanceof HTMLElement && bar.classList.contains("tabs-bar") ? bar.offsetHeight : 0;
    const top = el.getBoundingClientRect().top + window.scrollY - under;
    if (window.scrollY > top) window.scrollTo({ top, behavior: "instant" });
  }, [search.part, search.section]);

  const pick = useCallback(
    (p: Part, section: string | undefined, replace?: boolean) =>
      void navigate({ to: "/$workspace/specs/$slug", params: { workspace, slug }, search: { ...search, thread: undefined, part: p, section }, replace, resetScroll: false }),
    [navigate, workspace, slug, search],
  );

  const showSession = newSpec || (search.writing === "changes" && !!writing.data);
  if (showSession) {
    if (!writing.data) return writing.error && !newSpec ? <Problem error={writing.error} /> : <Loading />;
    const session = writing.data;
    return (
      <WritingView
        session={session}
        doc={summary}
        part={search.part}
        section={search.section}
        onPick={pick}
        onDiscarded={() => void navigate({ to: "/$workspace", params: { workspace } })}
        banner={
          session.rewrite ? (
            <RewriteBar
              showing
              agent={session.clientName ?? "an agent"}
              note={session.note}
              revision={session.liveRevisionNumber}
              onToggle={() => void navigate({ to: "/$workspace/specs/$slug", params: { workspace, slug }, search: { ...search, writing: undefined }, resetScroll: false })}
            />
          ) : null
        }
      />
    );
  }
  if (documents.isLoading || view.isLoading) return <Loading />;
  if (view.error) return <Problem error={view.error} />;
  const v = view.data!;
  const doc = v.document;
  const parts = (["design", "implementation", "instructions"] as const).filter((p) => v.sections.some((s) => s.part === p));
  // A part the document does not have (an old link, say) falls back to its first part.
  const part: Part = search.part && parts.includes(search.part) ? search.part : (parts[0] ?? "design");
  const sections = v.sections.filter((s) => s.part === part);
  const current = sections.find((s) => s.key === search.section) ?? sections[0];
  const go = (next: SpecSearch, how: Enter["how"]) => {
    const toPart = next.part ?? part;
    setEnter({ to: `${toPart}/${next.section ?? v.sections.find((s) => s.part === toPart)?.key ?? ""}`, how });
    void navigate({ to: "/$workspace/specs/$slug", params: { workspace, slug }, search: { ...search, thread: undefined, ...next }, resetScroll: false });
  };
  const focusThread = (thread: string | undefined) => void navigate({ to: "/$workspace/specs/$slug", params: { workspace, slug }, search: { ...search, thread }, replace: true, resetScroll: false });
  // Threads of this part, each on its tab; one whose section is gone goes on the part's first tab.
  const keys = new Set(sections.map((s) => s.key));
  const partThreads = (threadsQuery.data ?? []).filter((t) => t.part === part);
  // General threads (a reviewer's note on the whole spec) sit at the top on every tab.
  const general = (threadsQuery.data ?? []).filter((t) => t.part === null);
  const tabOf = (t: CommentThread) => (t.section && keys.has(t.section) ? t.section : sections[0]?.key);
  const commentsIn = (key: string) => partThreads.filter((t) => !t.resolved && tabOf(t) === key).length;
  const commented = (section: string, children: ReactNode) => (
    <Comments
      key={`${part}/${section}`}
      documentId={doc.id}
      revision={v.revision.number}
      part={part}
      section={section}
      threads={[...general, ...(part === "instructions" ? partThreads : partThreads.filter((t) => tabOf(t) === section))]}
      focused={search.thread}
      onFocus={focusThread}
    >
      {children}
    </Comments>
  );
  const open = openQuestions(v.sections);
  const openIn = (key: string) => open.filter((q) => q.section === key).length;
  const approved = v.approvedRevisionNumber;

  return (
    <MentionPeople.Provider value={people.data ?? []}>
      <section className="wrap">
        <SpecHero
          kind={doc.type}
          title={doc.title}
          summary={doc.summary}
        />
        <DocFields doc={doc} status={<Status key={doc.id} view={v} />} />
        {writing.data?.rewrite ? (
          <RewriteBar
            showing={false}
            agent={writing.data.clientName ?? "an agent"}
            note={writing.data.note}
            revision={writing.data.liveRevisionNumber}
            onToggle={() => void navigate({ to: "/$workspace/specs/$slug", params: { workspace, slug }, search: { ...search, writing: "changes" }, resetScroll: false })}
          />
        ) : null}
        <PartsRow parts={parts.map((p) => ({ key: p, label: PART_LABEL[p] }))} selected={part} onSelect={(p) => go({ part: p, section: undefined }, "fade")} />
      </section>
      {part !== "instructions" ? (
        <SectionTabs key={part} sections={sections.map((s) => ({ key: s.key, title: s.title, open: openIn(s.key), comments: commentsIn(s.key) }))} selected={current?.key ?? ""} onSelect={(key) => go({ section: key }, sections.findIndex((s) => s.key === key) < sections.findIndex((s) => s.key === current?.key) ? "backward" : "forward")} />
      ) : null}

      <main className="wrap" ref={main}>
        {approved !== null && v.revision.number !== approved ? (
          <p className="notice">
            You are looking at revision {v.revision.number}. The approved revision is{" "}
            <Link to="/$workspace/specs/$slug" params={{ workspace, slug }} search={{ revision: String(approved) }}>{approved}</Link>.
          </p>
        ) : null}
        {part !== "instructions" && doc.waitingForMe && doc.status === "in_review" && v.revision.state === "proposed" ? (
          <Review
            view={v}
            parts={parts}
            threads={threadsQuery.data ?? []}
            threadLink={(thread, children) => <Link to="/$workspace/specs/$slug" params={{ workspace, slug }} search={{ ...search, thread }} resetScroll={false}>{children}</Link>}
          />
        ) : null}
        {/* Only the content changes with a tab or a part: it slides in from the side of the tab picked, or fades in for a part. */}
        <div className="content" key={`${part}/${current?.key ?? ""}`} data-enter={enter?.to === `${part}/${current?.key ?? ""}` ? enter.how : undefined}>
          {threadsQuery.error ? <p className="error-text" role="alert">Comments could not be loaded: {threadsQuery.error.message}</p> : null}
          {part === "instructions" && current ? (
            commented(current.key, <InstructionsView markdown={sections.map((s) => s.markdown).join("\n\n")} tools={<CommentTools />} />)
          ) : current ? (
            commented(current.key, <SectionView key={`${part}/${current.key}`} title={current.title} markdown={current.markdown} open={openIn(current.key)} tools={<CommentTools />} />)
          ) : (
            <p className="empty">This part has no sections.</p>
          )}
        </div>
      </main>

      {about ? <About view={v} /> : null}
      <SpecFooter>
        <button type="button" aria-expanded={about} onClick={() => setAbout(!about)}>about this spec</button>
        <a download={`${doc.slug}.md`} href={`data:text/markdown;charset=utf-8,${encodeURIComponent(v.source)}`}>download markdown</a>
      </SpecFooter>
    </MentionPeople.Provider>
  );
}
