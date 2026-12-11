import type { OutlineItem, PassSummary, WritingEvent, WritingPass, WritingTab } from "@specline/contract";
import { type DiffBlock, diffBlocks, diffWords } from "@specline/markdown";
import { type ReactNode, useMemo, useState } from "react";
import { AgentMark, ago, Button, LiveActivity, Segmented } from "../app/primitives";
import { Markdown } from "./Markdown";

const PART_LABEL = { design: "Design", implementation: "Implementation", instructions: "Instructions" } as const;

/** How a tab of a writing session is marked in the tab row. */
export type TabMark = "planned" | "new" | "changed" | "moved" | "removed";

const tabId = (tab: { part: string; key: string }) => `${tab.part}/${tab.key}`;

/**
 * A tab's mark: removed from the outline, not written yet, new (nothing to compare with), changed by
 * its latest pass, or moved within the outline since its last change. Unchanged tabs have none.
 */
export function tabMark(tab: WritingTab, previousOutline: ReadonlyArray<OutlineItem> | null, outline: ReadonlyArray<OutlineItem>): TabMark | undefined {
  if (tab.removed) return "removed";
  if (!tab.pass) return tab.kept === null ? "planned" : undefined;
  if (tab.pass.baseline === null) return "new";
  const { added, changed, removed } = tab.pass.summary;
  if (added + changed + removed > 0) return "changed";
  if (previousOutline) {
    const order = (items: ReadonlyArray<OutlineItem>) => items.filter((i) => !i.removed && previousOutline.some((p) => tabId(p) === tabId(i)) && outline.some((o) => tabId(o) === tabId(i))).map(tabId);
    const before = order(previousOutline);
    const after = order(outline);
    if (before.indexOf(tabId(tab)) !== after.indexOf(tabId(tab))) return "moved";
  }
  return undefined;
}

// ---------- The activity bar ----------

/** What the agent did while writing, newest first. */
export function Timeline({ events }: { events: ReadonlyArray<WritingEvent> }) {
  if (!events.length) return null;
  return (
    <ol className="timeline" aria-label="Timeline">
      {events.map((e, i) => (
        <li key={`${e.at}-${i}`}>
          <time dateTime={e.at}>{new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
          <span>{e.detail}</span>
          <span className="counts">{e.summary ? <Counts summary={e.summary} short /> : null}</span>
        </li>
      ))}
    </ol>
  );
}

function Counts({ summary, short }: { summary: PassSummary; short?: boolean }) {
  const { added, changed, removed } = summary;
  return (
    <>
      {added ? <span className="a">{short ? `+${added}` : `+${added} added`}</span> : null}
      {changed ? <span className="c">{short ? `~${changed}` : `${changed} changed`}</span> : null}
      {removed ? <span className="r">{short ? `−${removed}` : `${removed} removed`}</span> : null}
    </>
  );
}

/**
 * The agent writing the spec and one sentence on what it is doing, which opens the timeline. Follow
 * agent, or Discard once it has stalled.
 */
export function ActivityBar({ agent, note, stalled, activeAt, follow, onFollow, onDiscard, timeline }: { agent: string; note: string; stalled: boolean; activeAt: string; follow: boolean; onFollow: (on: boolean) => void; onDiscard?: () => void; timeline: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="writing">
      <div className="writing-bar" data-stalled={stalled ? "" : undefined}>
        <span className="wb-agent"><AgentMark />{agent}</span>
        <button type="button" className="wb-now" aria-expanded={open} title="Show what the agent did" onClick={() => setOpen(!open)}>
          {stalled ? (
            <span className="wb-stalled"><i aria-hidden="true" />Stalled · last heard from {ago(activeAt)}</span>
          ) : (
            <LiveActivity>{note || "Starting"}</LiveActivity>
          )}
        </button>
        {stalled && onDiscard ? (
          <Button small variant="danger" onClick={onDiscard}>Discard</Button>
        ) : (
          <button type="button" className="follow" role="switch" aria-checked={follow} onClick={() => onFollow(!follow)}>
            <i aria-hidden="true" />Follow agent
          </button>
        )}
      </div>
      {open ? timeline : null}
    </div>
  );
}

/** On a spec with a live revision: an agent is rewriting it. `showing` is true while the rewrite is shown instead. */
export function RewriteBar({ showing, agent, note, revision, onToggle }: { showing: boolean; agent: string; note: string; revision: number | null; onToggle: () => void }) {
  return (
    <div className="rewrite-bar">
      <LiveActivity>{showing ? `Showing the rewrite. Marks compare with revision ${revision ?? ""}`.trim() : `${agent} is rewriting this spec${note ? `: ${note}` : ""}`}</LiveActivity>
      <Button small onClick={onToggle}>{showing ? `Back to revision ${revision ?? ""}`.trim() : "See the changes"}</Button>
    </div>
  );
}

// ---------- Tabs ----------

/** A tab the agent plans but has not written: its intent, then the whole outline. */
export function PlannedTab({ tab, outline }: { tab: WritingTab; outline: ReadonlyArray<WritingTab> }) {
  return (
    <section aria-label={tab.title}>
      <div className="planned">
        <h2>{tab.title}</h2>
        {tab.intent ? <p>{tab.intent}</p> : null}
        <small>{tab.removed ? "Taken out of the outline" : "Not written yet"}</small>
      </div>
      <h3 className="outline-title">Outline</h3>
      <ul className="outline-list" aria-label="Outline">
        {outline.map((item) => (
          <li key={tabId(item)} data-removed={item.removed ? "" : undefined} data-written={item.pass || item.kept !== null ? "" : undefined}>
            <span>{PART_LABEL[item.part]}</span>
            <b>{item.title}</b>
            <span>{item.intent}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Above a written tab: which pass it is, what it is compared with, its counts, and Changes or Clean. */
export function PassNote({ pass, marks, onMarks }: { pass: WritingPass; marks: boolean; onMarks: (marks: boolean) => void }) {
  const against = pass.baselineRevision !== null ? `compared with revision ${pass.baselineRevision}` : pass.number > 1 ? `compared with pass ${pass.number - 1}` : "first pass";
  return (
    <div className="pass-note">
      <span>Pass {pass.number} · {ago(pass.writtenAt)} · {against}</span>
      <span className="counts"><Counts summary={pass.summary} /></span>
      <Segmented
        label="Show"
        options={[{ value: "marks", label: "Changes" }, { value: "clean", label: "Clean" }]}
        value={marks ? "marks" : "clean"}
        onChange={(v) => onMarks(v === "marks")}
      />
    </div>
  );
}

const STRUCTURE = /^(\|+|[-*+]|\d+[.)]|#{1,6}|>|:?-{3,}:?)$/;

/**
 * Wraps the words a change inserted or deleted in `<ins>`/`<del>` inside the block's Markdown. Table
 * pipes, list markers and line breaks stay outside the tags, so the block keeps its shape.
 */
export function markWords(before: string, after: string): string {
  const wrap = (text: string, tag: "ins" | "del") => {
    const out: string[] = [];
    let run: string[] = [];
    let gap = "";
    const flush = () => {
      if (run.length) out.push(`<${tag}>${run.join("")}</${tag}>`);
      run = [];
    };
    for (const token of text.match(/\s+|\S+/g) ?? []) {
      if (!token.trim()) {
        if (token.includes("\n")) {
          flush();
          out.push(gap, token);
          gap = "";
        } else if (run.length) gap = token;
        else out.push(token);
      } else if (STRUCTURE.test(token)) {
        flush();
        out.push(gap, token);
        gap = "";
      } else {
        if (gap) run.push(gap);
        gap = "";
        run.push(token);
      }
    }
    flush();
    out.push(gap);
    return out.join("");
  };
  return diffWords(before, after)
    .map((op) => (op.op === "same" ? op.text : wrap(op.text, op.op)))
    .join("");
}

const isDiagram = (markdown: string) => /^\s*(```|~~~)\s*mermaid/.test(markdown);

function ChangedBlock({ block }: { block: DiffBlock }) {
  const [before, setBefore] = useState(false);
  const words = !isDiagram(block.markdown) && block.before !== undefined;
  return (
    <div className="blk" data-c="changed">
      <span className="blk-tool"><Button small aria-pressed={before} onClick={() => setBefore(!before)}>{before ? "Hide before" : "Show before"}</Button></span>
      {before ? (
        <>
          <span className="before-label">Before</span>
          <div className="blk-before"><Markdown source={block.before ?? ""} /></div>
          <span className="before-label">Now</span>
        </>
      ) : null}
      <Markdown source={words && !before ? markWords(block.before!, block.markdown) : block.markdown} />
    </div>
  );
}

function RemovedBlock({ block }: { block: DiffBlock }) {
  const [shown, setShown] = useState(false);
  const line = block.markdown.replace(/\s+/g, " ").trim();
  return (
    <div className="blk" data-c="removed">
      <div className="removed-line">
        <b>Removed</b>
        {shown ? null : <s>{line}</s>}
        <Button small aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? "Hide" : "Show"}</Button>
      </div>
      {shown ? <div className="blk-before"><Markdown source={block.markdown} /></div> : null}
    </div>
  );
}

/** A written tab, with what its latest pass added, changed and removed marked block by block, or clean. */
export function PassView({ pass, marks }: { pass: WritingPass; marks: boolean }) {
  const blocks = useMemo(() => (marks ? diffBlocks(pass.baseline, pass.markdown) : []), [marks, pass.baseline, pass.markdown]);
  if (!marks) return <Markdown source={pass.markdown} />;
  return (
    <div className="pass">
      {blocks.map((block, i) =>
        block.status === "changed" ? (
          <ChangedBlock key={i} block={block} />
        ) : block.status === "removed" ? (
          <RemovedBlock key={i} block={block} />
        ) : (
          <div key={i} className="blk" data-c={block.status === "added" ? "added" : undefined}>
            <Markdown source={block.markdown} />
          </div>
        ),
      )}
    </div>
  );
}
