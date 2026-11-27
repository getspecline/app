import { type ReactNode, useState } from "react";
import { Button, type DocStatus, StatusPill } from "../app/primitives";
import { Tabs } from "../app/Tabs";
import { Bubble } from "../comments/Thread";
import { Markdown } from "./Markdown";
import { slug } from "./rehype-specline";

/** The spec's head: where it sits, its title and its one-line summary. */
export function SpecHero({ crumbs, title, summary }: { crumbs: ReactNode; title: string; summary?: string }) {
  return (
    <div className="hero">
      <div className="crumbs">{crumbs}</div>
      <h1>{title}</h1>
      {summary ? <p className="summary">{summary}</p> : null}
    </div>
  );
}

/** The three parts as big words, and the spec's status at the end of the row. */
export function PartsRow<P extends string>({ parts, selected, onSelect, status, statusTitle }: { parts: ReadonlyArray<{ key: P; label: string }>; selected: P; onSelect: (part: P) => void; status: DocStatus; statusTitle?: string }) {
  return (
    <div className="parts-row">
      <div className="parts" role="group" aria-label="Part of the spec">
        {parts.map((p) => (
          <button key={p.key} type="button" aria-pressed={p.key === selected} onClick={() => onSelect(p.key)}>
            {p.label}
          </button>
        ))}
      </div>
      <StatusPill status={status} title={statusTitle} />
    </div>
  );
}

/** The sticky row of tabs: one per `#` heading of the part, with its counts of open comments and open questions. */
export function SectionTabs({ sections, selected, onSelect }: { sections: ReadonlyArray<{ key: string; title: string; open: number; comments?: number }>; selected: string; onSelect: (key: string) => void }) {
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
          label: s.comments ? (
            <>
              {s.title}
              <span className="tab-comments" title={`${s.comments} open comment${s.comments === 1 ? "" : "s"}`}>
                <Bubble />
                {s.comments}
              </span>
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

/** Asks the reviewer to decide. Requesting changes asks what needs to change first. */
export function ReviewBanner({ revision, note, busy, error, onApprove, onRequestChanges }: { revision: number; note: string; busy?: boolean; error?: string | null; onApprove: () => void; onRequestChanges: (reason: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <section className="review" aria-label="Review">
      <ReviewIcon />
      <div>
        <h2>Waiting for your review</h2>
        <p>Revision {revision}. {note}</p>
      </div>
      {asking ? null : (
        <div className="actions">
          <Button variant="fill" disabled={busy} onClick={onApprove}>Approve</Button>
          <Button disabled={busy} onClick={() => setAsking(true)}>Request changes</Button>
        </div>
      )}
      {asking ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onRequestChanges(reason);
          }}
        >
          <label className="visually-hidden" htmlFor="review-reason">What needs to change?</label>
          <textarea id="review-reason" className="input" required rows={3} placeholder="What needs to change?" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          <div className="actions">
            <Button variant="fill" type="submit" disabled={busy}>Request changes</Button>
            <Button onClick={() => setAsking(false)}>Cancel</Button>
          </div>
        </form>
      ) : null}
      {error ? <p className="error-text" role="alert">{error}</p> : null}
    </section>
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
