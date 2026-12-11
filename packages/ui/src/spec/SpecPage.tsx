import { type ReactNode, useState } from "react";
import { Avatar } from "../app/Avatar";
import { Dialog } from "../app/Dialog";
import { Menu } from "../app/Menu";
import { Button, type DocKind, DocKindBadge, type DocStatus, Field, STATUS_LABEL, StatusPill } from "../app/primitives";
import { Tabs } from "../app/Tabs";
import { Bubble } from "../comments/Thread";
import { Markdown } from "./Markdown";
import { slug } from "./rehype-specline";
import type { TabMark } from "./Writing";

const MARK_LABEL: Partial<Record<TabMark, string>> = { new: "New", changed: "Changed", moved: "Moved" };

/** The spec's head: its title and its one-line summary. */
export function SpecHero({ title, summary, kind }: { title: string; summary?: string; kind?: DocKind }) {
  return (
    <div className="hero" data-kind={kind}>
      {kind ? <DocKindBadge kind={kind} label /> : null}
      <h1>{title}</h1>
      {summary ? <p className="summary">{summary}</p> : null}
    </div>
  );
}

export type SpecMove = "request_review" | "withdraw" | "reject" | "reopen";

const MOVE_LABEL: Record<SpecMove, string> = {
  request_review: "Request review…",
  withdraw: "Withdraw from review",
  reject: "Reject…",
  reopen: "Reopen",
};

/** The status pill. For someone who may change the spec's state it opens a menu of the moves that fit now. */
export function StatusMenu({ status, title, moves, onMove }: { status: DocStatus; title?: string; moves: ReadonlyArray<SpecMove>; onMove: (move: SpecMove) => void }) {
  if (!moves.length) return <StatusPill status={status} title={title} />;
  return (
    <Menu
      className="status-menu"
      label={`Status: ${STATUS_LABEL[status]}. Change`}
      button={
        <span className="status" data-s={status} title={title}>
          {STATUS_LABEL[status]}
          <svg className="status-caret" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" /></svg>
        </span>
      }
    >
      {moves.map((move) => (
        <button key={move} type="button" role="menuitem" onClick={() => onMove(move)}>
          {MOVE_LABEL[move]}
        </button>
      ))}
    </Menu>
  );
}

/** The three parts as big words. */
export function PartsRow<P extends string>({ parts, selected, onSelect }: { parts: ReadonlyArray<{ key: P; label: string }>; selected: P; onSelect: (part: P) => void }) {
  return (
    <div className="parts-row">
      <div className="parts" role="group" aria-label="Part of the spec">
        {parts.map((p) => (
          <button key={p.key} type="button" aria-pressed={p.key === selected} onClick={() => onSelect(p.key)}>
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The sticky row of tabs: one per `#` heading of the part, with its counts of open comments and open
 * questions. While an agent writes the spec, each tab carries its mark and the agent's tab a pulsing dot.
 */
export function SectionTabs({ sections, selected, onSelect }: { sections: ReadonlyArray<{ key: string; title: string; open: number; comments?: number; mark?: TabMark; agent?: boolean }>; selected: string; onSelect: (key: string) => void }) {
  if (!sections.length) return null;
  return (
    <nav className="tabs-bar" aria-label="Sections">
      <Tabs
        className="wrap"
        label="Sections"
        selected={selected}
        onSelect={onSelect}
        items={sections.map((s) => ({
          key: s.key,
          mark: s.mark,
          label:
            s.comments || s.mark || s.agent ? (
              <>
                {s.title}
                {s.comments ? (
                  <span className="tab-comments" title={`${s.comments} open comment${s.comments === 1 ? "" : "s"}`}>
                    <Bubble />
                    {s.comments}
                  </span>
                ) : null}
                {s.mark && MARK_LABEL[s.mark] ? <span className="tab-mark" data-m={s.mark}>{MARK_LABEL[s.mark]}</span> : null}
                {s.agent ? <span className="tab-agent" title="The agent is on this tab" /> : null}
              </>
            ) : (
              s.title
            ),
          count: s.open,
          countTitle: `${s.open} open question${s.open === 1 ? "" : "s"}`,
        }))}
      />
    </nav>
  );
}

const ReviewIcon = () => (
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <rect x="10" y="6" width="38" height="50" rx="8" fill="#fff" />
    <rect x="17" y="16" width="22" height="4" rx="2" fill="#b6cbe8" />
    <rect x="17" y="25" width="16" height="4" rx="2" fill="#b6cbe8" />
    <rect x="17" y="34" width="20" height="4" rx="2" fill="#b6cbe8" />
    <circle cx="46" cy="46" r="13" fill="#1f4f8f" />
    <path d="M40 46 l4 4 l8 -9" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** One of the reviewer's own open threads on the revision, as the request-changes dialog lists it. */
export interface ReviewThread {
  id: string;
  /** Where it is, e.g. "Design · Behaviour". */
  where: string;
  /** Its first comment. */
  text: string;
}

/**
 * Asks the reviewer to decide. Requesting changes shows the open threads they left on this revision and
 * takes an optional overall note, required only when they left none. Approving always asks first, and
 * says so when threads are still open.
 */
export function ReviewBanner({ revision, note, waitingOn = 0, busy, error, openThreads, myThreads, threadLink, onApprove, onRequestChanges }: { revision: number; note: string; waitingOn?: number; busy?: boolean; error?: string | null; openThreads: number; myThreads: ReadonlyArray<ReviewThread>; threadLink: (id: string, children: ReactNode) => ReactNode; onApprove: () => void; onRequestChanges: (note: string) => void }) {
  const [asking, setAsking] = useState<"approve" | "changes" | null>(null);
  const [reason, setReason] = useState("");
  const noteRequired = myThreads.length === 0;
  const close = () => setAsking(null);
  const failed = error ? <p className="error-text" role="alert">{error}</p> : null;
  return (
    <>
      <section className="review" aria-label="Review">
        <ReviewIcon />
        <div>
          <h2>Waiting for your review</h2>
          <p>Revision {revision}. {note}</p>
        </div>
        <div className="actions">
          <Button variant="fill" disabled={busy} onClick={() => setAsking("approve")}>Approve</Button>
          <Button disabled={busy} onClick={() => setAsking("changes")}>Request changes</Button>
        </div>
        {asking ? null : failed}
      </section>

      <Dialog
        open={asking === "approve"}
        onClose={close}
        title={openThreads ? `Approve with ${openThreads} open comment${openThreads === 1 ? "" : "s"}?` : `Approve revision ${revision}?`}
        actions={
          <>
            <Button variant="fill" disabled={busy} onClick={onApprove}>{busy ? "Approving…" : "Approve"}</Button>
            <Button onClick={close}>Cancel</Button>
          </>
        }
      >
        <p className="dialog-text">
          {waitingOn
            ? `Your approval is recorded on revision ${revision}. ${waitingOn === 1 ? "One more reviewer has" : `${waitingOn} more reviewers have`} to approve before builders work from it.`
            : `This approves revision ${revision}: it becomes the version builders, people and agents, work from.`}
          {openThreads ? ` ${openThreads === 1 ? "One comment thread is" : `${openThreads} comment threads are`} still open on this spec. ${openThreads === 1 ? "It stays" : "They stay"} open after you approve.` : ""}
        </p>
        {failed}
      </Dialog>

      <Dialog open={asking === "changes"} onClose={close} title="Request changes">
        <form
          className="form review-changes"
          onSubmit={(e) => {
            e.preventDefault();
            onRequestChanges(reason.trim());
          }}
        >
          {myThreads.length ? (
            <>
              <p className="dialog-text">Your {myThreads.length === 1 ? "comment" : `${myThreads.length} comments`} on revision {revision} {myThreads.length === 1 ? "goes" : "go"} to the author:</p>
              <ul className="review-threads">
                {myThreads.map((t) => (
                  <li key={t.id} onClick={close}>
                    {threadLink(
                      t.id,
                      <>
                        <small>{t.where}</small>
                        <span>{t.text}</span>
                      </>,
                    )}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="dialog-text">Say what needs to change, or cancel and comment on the spec where it needs to change.</p>
          )}
          <Field label={noteRequired ? "What needs to change?" : "Overall note (optional)"}>
            <textarea className="input" rows={3} required={noteRequired} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus={noteRequired} />
          </Field>
          {failed}
          <div className="actions dialog-actions">
            <Button variant="fill" type="submit" disabled={busy || (noteRequired && !reason.trim())}>{busy ? "Sending…" : "Request changes"}</Button>
            <Button onClick={close}>Cancel</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/** Asks who should review the spec. Mount it only while it is open, so it starts empty each time. */
export function RequestReviewDialog({ people, initial = [], busy, error, onClose, onSubmit }: { people: ReadonlyArray<{ id: string; name: string }>; initial?: ReadonlyArray<string>; busy?: boolean; error?: string | null; onClose: () => void; onSubmit: (reviewers: string[]) => void }) {
  const [picked, setPicked] = useState<ReadonlyArray<string>>(initial);
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id]);
  return (
    <Dialog open onClose={onClose} title="Request review">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit([...picked]);
        }}
      >
        <fieldset className="choices">
          <legend>Who should review it? Everyone you pick has to approve.</legend>
          {people.map((p) => (
            <label key={p.id}>
              <input type="checkbox" checked={picked.includes(p.id)} onChange={() => toggle(p.id)} />
              <Avatar seed={p.id} size={22} />
              <span>{p.name}</span>
            </label>
          ))}
        </fieldset>
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        <div className="actions dialog-actions">
          <Button variant="fill" type="submit" disabled={busy || picked.length === 0}>{busy ? "Sending…" : "Request review"}</Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Asks for an optional reason before rejecting. With `proposal`, only that revision is rejected and the approved one stays. Mount it only while it is open. */
export function RejectDialog({ proposal, busy, error, onClose, onSubmit }: { proposal?: number; busy?: boolean; error?: string | null; onClose: () => void; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <Dialog open onClose={onClose} title={proposal ? `Reject revision ${proposal}?` : "Reject this spec?"}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(reason.trim());
        }}
      >
        <p className="dialog-text">{proposal ? "The approved revision stays. To propose again, submit a new revision." : "It is marked as not going ahead. You can reopen it later."}</p>
        <Field label="Why" hint="Optional. Shown as a comment on the spec.">
          <textarea className="input" rows={3} maxLength={10000} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        <div className="actions dialog-actions">
          <Button variant="danger" type="submit" disabled={busy}>{busy ? "Rejecting…" : "Reject"}</Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** `##` headings of a tab, for the jump links. */
const subheadings = (markdown: string) => {
  const out: string[] = [];
  let fence = false;
  for (const line of markdown.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const h = !fence && /^## (.+?)\s*#*\s*$/.exec(line);
    if (h) out.push(h[1]!.replace(/\*\*|__|`|\[([^\]]*)\]\([^)]*\)/g, "$1"));
  }
  return out;
};

/**
 * One tab: its title, how many questions are still open, jump links when it is long, then its Markdown.
 * `tools` sit beside the title (the comment controls); the Markdown is what comments anchor to.
 */
export function SectionView({ title, markdown, open, tools }: { title: string; markdown: string; open: number; tools?: ReactNode }) {
  const heads = subheadings(markdown);
  return (
    <section>
      {tools ? (
        <div className="sec-head">
          <h2 className="sec-title">{title}</h2>
          {tools}
        </div>
      ) : (
        <h2 className="sec-title">{title}</h2>
      )}
      {open ? <p className="open-note">{open} open question{open === 1 ? "" : "s"} keep{open === 1 ? "s" : ""} this spec from being ready to build</p> : null}
      {heads.length >= 3 ? (
        <nav className="onpage" aria-label="On this page">
          <span>On this page</span>
          {heads.map((h, i) => (
            <button key={i} type="button" onClick={() => document.getElementById(slug(h))?.scrollIntoView({ behavior: "smooth", block: "start" })}>
              {h}
            </button>
          ))}
        </nav>
      ) : null}
      <div data-comment-root>
        <Markdown source={markdown} />
      </div>
    </section>
  );
}

/** The Instructions part: one Markdown document for the agent, shown exactly as it receives it. `tools` go in its bar. */
export function InstructionsView({ markdown, tools }: { markdown: string; tools?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  return (
    <section className="instructions" aria-label="Instructions">
      <div className="instructions-bar">
        <span>Input for the agent that builds this, exactly as it receives it. Not reviewed.</span>
        <div className="actions">
          {tools}
          <Button
            onClick={async () => {
              await navigator.clipboard.writeText(markdown);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      </div>
      <pre data-comment-root>{markdown}</pre>
    </section>
  );
}

/** The foot of a spec: the word mark, and what you can do with the spec as a whole. */
export function SpecFooter({ children }: { children: ReactNode }) {
  return (
    <footer className="wrap foot">
      <span className="word" aria-hidden="true">specline</span>
      <nav aria-label="This spec">{children}</nav>
    </footer>
  );
}
