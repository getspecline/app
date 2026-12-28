import { type CommentThread, type DocumentView, mentionsAsText, type Part } from "@specline/contract";
import { ago, CommentTools, Commentable, Loading, MentionPeople, openQuestions, Problem, RejectDialog, RequestReviewDialog, ReviewBanner, RewriteBar, Markdown, Select, SpecFooter, type SpecMove, StatusMenu, STATUS_LABEL } from "@specline/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { type ReactNode, useCallback, useState } from "react";
import { call } from "../api";
import { useCommentActions, usePeople, useThreads } from "../comments";
import { DocFields } from "../DocFields";
import { useDocuments, useTeam } from "../documents";
import { useWorkspaceSlug } from "../workspace";
import { useWriting, WritingView } from "../Writing";
import { useMembership } from "./Layout";
import { SpecReader } from "./SpecReader";

interface SpecSearch {
  topic?: string;
  part?: Part;
  section?: string;
  revision?: string;
  /** The focused comment thread, so a link can point at one. */
  thread?: string;
  /** "changes": show the rewrite an agent is writing instead of the live revision. */
  writing?: string;
}

const STATE_LABEL = { draft: "draft", proposed: "in review", approved: "approved", changes_requested: "changes requested", rejected: "rejected" } as const;

function Review({ view, threads, threadLink }: { view: DocumentView; threads: ReadonlyArray<CommentThread>; threadLink: (id: string, children: ReactNode) => ReactNode }) {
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
  const note = `You review the whole spec.${asked.length > 1 ? ` ${approved} of ${asked.length} reviewers approved; everyone has to.` : ""}`;
  const open = threads.filter((t) => !t.resolved);
  // The reviewer's own open threads on this revision (not their agent's): what requesting changes sends back.
  const mine = open
    .filter((t) => t.revisionNumber === view.revision.number && t.comments[0]?.mine && !t.comments[0].viaAgent && t.part !== null)
    .map((t) => ({ id: t.id, where: t.sectionTitle ?? t.section ?? "Document", text: t.comments[0]!.deleted ? "Comment deleted" : mentionsAsText(t.comments[0]!.body, t.comments[0]!.mentions) }));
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

/** Section content with its comments; new threads go to `section` of the revision being read. */
function Comments({ documentId, revision, part, section, threads, focused, onFocus, children }: { documentId: string; revision: number; part: Part; section: string; threads: ReadonlyArray<CommentThread>; focused?: string; onFocus: (id: string | undefined) => void; children: ReactNode }) {
  const actions = useCommentActions(documentId, revision, part, section);
  return <Commentable threads={threads} focused={focused} onFocus={onFocus} actions={actions}>{children}</Commentable>;
}

export function Spec() {
  const { workspace, slug } = useParams({ from: "/$workspace/specs/$slug" });
  const search = useSearch({ from: "/$workspace/specs/$slug" }) as SpecSearch;
  const navigate = useNavigate();
  const [about, setAbout] = useState(false);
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

  const pick = useCallback(
    (p: Part, section: string | undefined, replace?: boolean) =>
      void navigate({ to: "/$workspace/specs/$slug", params: { workspace, slug }, search: { ...search, thread: undefined, topic: undefined, part: p, section }, replace, resetScroll: false }),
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
  const focusThread = (thread: string | undefined) => void navigate({ to: "/$workspace/specs/$slug", params: { workspace, slug }, search: { ...search, thread }, replace: true, resetScroll: false });
  const count = openQuestions(v.sections).length;
  // General and orphaned threads appear once. Keep the original part and key for quote anchors.
  const owner = (t: CommentThread) => v.sections.find(s => s.part === t.part && s.key === t.section)
    ?? v.sections.find(s => s.part === t.part) ?? v.sections[0];

  const approved = v.approvedRevisionNumber;

  return (
    <MentionPeople.Provider value={people.data ?? []}>
      <SpecReader key={v.revision.id} title={doc.title} summary={doc.summary} revision={v.revision.number}>
        <DocFields doc={doc} status={<Status key={doc.id} view={v} />}>
          <Select small label="Revision history" value={String(v.revision.number)}
            shown={`Revision ${v.revision.number}`}
            options={v.revisions.map(r => ({ value: String(r.number), label: `Revision ${r.number} · ${STATE_LABEL[r.state]}`, hint: r.author.name }))}
            onChange={revision => void navigate({ to: "/$workspace/specs/$slug", params: { workspace, slug }, search: { revision } })} />
          <small>{doc.type === "research" ? "Research" : "Specification"} · {v.revision.author.name}</small>
          {count > 0 && <small>{count} open question{count === 1 ? "" : "s"}</small>}
        </DocFields>
        {writing.data?.rewrite ? (
          <RewriteBar
            showing={false}
            agent={writing.data.clientName ?? "an agent"}
            note={writing.data.note}
            revision={writing.data.liveRevisionNumber}
            onToggle={() => void navigate({ to: "/$workspace/specs/$slug", params: { workspace, slug }, search: { ...search, writing: "changes" }, resetScroll: false })}
          />
        ) : null}
        {approved !== null && v.revision.number !== approved ? (
          <p className="notice">
            You are looking at revision {v.revision.number}. The approved revision is{" "}
            <Link to="/$workspace/specs/$slug" params={{ workspace, slug }} search={{ revision: String(approved) }}>{approved}</Link>.
          </p>
        ) : null}
        {doc.waitingForMe && doc.status === "in_review" && v.revision.state === "proposed" ? (
          <Review
            view={v}
            threads={threadsQuery.data ?? []}
            threadLink={(thread, children) => <Link to="/$workspace/specs/$slug" params={{ workspace, slug }} search={{ ...search, thread }} resetScroll={false}>{children}</Link>}
          />
        ) : null}
        {threadsQuery.error && <p className="error-text" role="alert">Comments could not be loaded: {threadsQuery.error.message}</p>}
        {!v.sections.length && <p className="empty">This document has no topics.</p>}
        {v.sections.map(section => {
          const threads = (threadsQuery.data ?? []).filter(t => owner(t) === section);
          const summary = v.sections.length === 1 && section.title === "Summary";
          const id = section.part + "/" + section.key;
          return (
            <section key={id} data-spec-section={id} data-title={section.title} data-summary={summary || undefined}>
              {!summary && <h2 className="spec-heading">{section.title}</h2>}
              <Comments documentId={doc.id} revision={v.revision.number} part={section.part} section={section.key}
                threads={threads} focused={threads.some(t => t.id === search.thread) ? search.thread : undefined} onFocus={focusThread}>
                <CommentTools />
                <div data-comment-root><Markdown source={section.markdown} /></div>
              </Comments>
            </section>
          );
        })}
        {about ? <About view={v} /> : null}
        <SpecFooter>
          <button type="button" aria-expanded={about} onClick={() => setAbout(!about)}>about this spec</button>
          <a download={`${doc.slug}.md`} href={`data:text/markdown;charset=utf-8,${encodeURIComponent(v.source)}`}>download markdown</a>
        </SpecFooter>
      </SpecReader>
    </MentionPeople.Provider>
  );
}
