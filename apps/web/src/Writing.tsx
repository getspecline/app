import type { DocumentSummary, Part, WritingSession } from "@specline/contract";
import { ActivityBar, ConfirmDialog, Markdown, openQuestions, PassNote, PassView, StatusPill, tabMark, Timeline } from "@specline/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { SpecReader } from "./pages/SpecReader";
import { call } from "./api";
import { DocFields } from "./DocFields";

const FOLLOW_KEY = "specline:follow-agent";


/**
 * The agent writing this spec, if one is. Polls every 2 s while there is a session, and slowly
 * otherwise to notice one starting. When the session ends, the spec and the lists are read again.
 */
export function useWriting(slug: string) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["writing", slug],
    queryFn: () => call((api) => api.documents.getWriting({ params: { id: slug } })),
    refetchInterval: (q) => (q.state.data ? 2_000 : 15_000),
    retry: false,
  });
  const had = useRef(false);
  useEffect(() => {
    if (query.data) had.current = true;
    else if (query.data === null && had.current) {
      had.current = false;
      void queryClient.invalidateQueries({ queryKey: ["document", slug] });
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
    }
  }, [query.data, queryClient, slug]);
  return query;
}

/** Follow agent, remembered per viewer. Off unless they turned it on. */
export function useFollow(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(FOLLOW_KEY) === "on";
    } catch {
      return false;
    }
  });
  const set = (next: boolean) => {
    setOn(next);
    try {
      localStorage.setItem(FOLLOW_KEY, next ? "on" : "off");
    } catch {
      // Without storage the choice lasts for this page only.
    }
  };
  return [on, set];
}

const tabId = (tab: { part: Part; key: string }) => `${tab.part}/${tab.key}`;

export function WritingView({ session, doc, banner, part: wantedPart, section, onPick, onDiscarded }: { session: WritingSession; doc: DocumentSummary | undefined; banner?: ReactNode; part?: Part; section?: string; onPick: (part: Part, section: string | undefined, replace?: boolean) => void; onDiscarded: () => void }) {
  const queryClient = useQueryClient();
  const [follow, setFollow] = useFollow();
  const [marks, setMarks] = useState(true);
  const [discarding, setDiscarding] = useState(false);
  const discard = useMutation({
    mutationFn: () => call((api) => api.documents.discardWriting({ params: { id: session.documentId } })),
    onSuccess: (result) => {
      setDiscarding(false);
      void queryClient.invalidateQueries();
      if (result.deleted) onDiscarded();
    },
  });

  const outline = session.tabs.filter((t) => !t.removed);
  const count = openQuestions(outline.map(t => ({ ...t, markdown: t.pass?.markdown ?? t.kept ?? "" }))).length;

  // Follow agent: go to the section the agent is on whenever that changes.
  const followed = useRef<string | null>(null);
  useEffect(() => {
    if (!follow || !session.sectionKey || followed.current === session.sectionKey) return;
    followed.current = session.sectionKey;
    const [p, key] = session.sectionKey.split("/") as [Part, string];
    if (session.tabs.some((t) => t.part === p && t.key === key) && (p !== wantedPart || key !== section)) onPick(p, key, true);
  }, [follow, session.sectionKey, session.tabs, wantedPart, section, onPick]);

  return (
    <>
      <SpecReader key={session.documentId} revision={session.liveRevisionNumber ?? 0} title={session.frontmatter.title} summary={session.frontmatter.summary}>
        {count > 0 && <div className="k-meta"><small>{count} open question{count === 1 ? "" : "s"}</small></div>}
        {doc ? <DocFields doc={doc} status={<StatusPill status={doc.status} stalled={session.stalled} />} /> : null}
        {banner}
        <ActivityBar
          agent={session.clientName ?? `${session.agent.name}'s agent`}
          note={session.note}
          stalled={session.stalled}
          activeAt={session.activeAt}
          follow={follow}
          onFollow={setFollow}
          onDiscard={session.mayDiscard ? () => setDiscarding(true) : undefined}
          timeline={<Timeline events={session.events} />}
        />
        {!session.tabs.length && <p className="empty">Waiting for the outline.</p>}
        {session.tabs.map(tab => {
          const id = tabId(tab);
          const summary = outline.length === 1 && !tab.removed && tab.title === "Summary";
          const mark = tabMark(tab, session.previousOutline, session.tabs);
          return (
            <section key={id} data-spec-section={id} data-title={tab.title} data-summary={summary || undefined}>
              {!summary && <h2 className="spec-heading">{tab.title}</h2>}
              {session.sectionKey === id && !session.stalled && <small>Writing here </small>}
              {mark && <small>{mark}</small>}
              {tab.removed ? <p>Taken out of the outline</p> : tab.pass ? (
                <>
                  <PassNote pass={tab.pass} marks={marks} onMarks={setMarks} />
                  <PassView pass={tab.pass} marks={marks} />
                </>
              ) : tab.kept !== null ? <Markdown source={tab.kept} /> : <p>{tab.intent || "Not written yet"}</p>}
            </section>
          );
        })}
      </SpecReader>
      <ConfirmDialog
        open={discarding}
        title={session.rewrite ? "Discard the rewrite?" : "Discard this spec?"}
        confirmLabel="Discard"
        busy={discard.isPending}
        error={discard.error?.message}
        onConfirm={() => discard.mutate()}
        onCancel={() => {
          discard.reset();
          setDiscarding(false);
        }}
      >
        <p className="dialog-text">
          {session.rewrite
            ? `What ${session.clientName ?? "the agent"} wrote is thrown away. The live revision stays as it is.`
            : `The spec and everything ${session.clientName ?? "the agent"} wrote for it are deleted.`}
        </p>
      </ConfirmDialog>
    </>
  );
}
