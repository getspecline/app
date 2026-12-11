import type { DocumentSummary, Part, WritingSession, WritingTab } from "@specline/contract";
import { ActivityBar, ConfirmDialog, Markdown, PartsRow, PassNote, PassView, PlannedTab, SectionTabs, SpecHero, StatusPill, tabMark, Timeline } from "@specline/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { call } from "./api";
import { DocFields } from "./DocFields";

const FOLLOW_KEY = "specline:follow-agent";
const PART_LABEL: Record<Part, string> = { design: "Design", implementation: "Implementation", instructions: "Instructions" };
const PARTS: ReadonlyArray<Part> = ["design", "implementation", "instructions"];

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

/**
 * A spec as the agent is writing it: the activity bar, the outline as tabs with their marks, and each
 * written tab with what its latest pass changed. Comments wait for the finished revision.
 */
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

  const parts = PARTS.filter((p) => session.tabs.some((t) => t.part === p));
  const part: Part = wantedPart && parts.includes(wantedPart) ? wantedPart : (parts[0] ?? "design");
  const tabs = session.tabs.filter((t) => t.part === part);
  const current: WritingTab | undefined = tabs.find((t) => t.key === section) ?? tabs[0];
  const outline = session.tabs.filter((t) => !t.removed);

  // Follow agent: go to the tab the agent is on whenever that changes.
  const followed = useRef<string | null>(null);
  useEffect(() => {
    if (!follow || !session.sectionKey || followed.current === session.sectionKey) return;
    followed.current = session.sectionKey;
    const [p, key] = session.sectionKey.split("/") as [Part, string];
    if (session.tabs.some((t) => t.part === p && t.key === key) && (p !== part || key !== current?.key)) onPick(p, key, true);
  }, [follow, session.sectionKey, session.tabs, part, current?.key, onPick]);

  return (
    <>
      <section className="wrap">
        <SpecHero kind={session.frontmatter.type ?? "spec"} title={session.frontmatter.title} summary={session.frontmatter.summary} />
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
        <PartsRow parts={parts.map((p) => ({ key: p, label: PART_LABEL[p] }))} selected={part} onSelect={(p) => onPick(p, undefined)} />
      </section>
      {part !== "instructions" ? (
        <SectionTabs
          key={part}
          sections={tabs.map((t) => ({ key: t.key, title: t.title, open: 0, mark: tabMark(t, session.previousOutline, session.tabs), agent: session.sectionKey === tabId(t) && !session.stalled }))}
          selected={current?.key ?? ""}
          onSelect={(key) => onPick(part, key)}
        />
      ) : null}
      <main className="wrap">
        <div className="content" key={current ? tabId(current) : part}>
          {!current ? (
            <p className="empty">This part has no tabs yet.</p>
          ) : !current.pass && current.kept !== null && !current.removed ? (
            <section aria-label={current.title}>
              {part !== "instructions" ? <h2 className="sec-title">{current.title}</h2> : null}
              <Markdown source={current.kept} />
            </section>
          ) : !current.pass || current.removed ? (
            <PlannedTab tab={current} outline={outline} />
          ) : (
            <section aria-label={current.title}>
              {part !== "instructions" ? <h2 className="sec-title">{current.title}</h2> : null}
              <PassNote pass={current.pass} marks={marks} onMarks={setMarks} />
              <PassView pass={current.pass} marks={marks} />
            </section>
          )}
        </div>
      </main>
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
