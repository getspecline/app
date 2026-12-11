import type { ButtonHTMLAttributes, ReactNode } from "react";

export const STATUS_LABEL = {
  writing: "Writing",
  draft: "Draft",
  in_progress: "In progress",
  in_review: "In review",
  approved: "Approved",
  rejected: "Rejected",
} as const;
export type DocStatus = keyof typeof STATUS_LABEL;

/** A document's status as a coloured pill with a dot. */
export function StatusPill({ status, title, stalled }: { status: DocStatus; title?: string; stalled?: boolean }) {
  return <span className="status" data-s={status} data-stalled={stalled ? "" : undefined} title={title}>{STATUS_LABEL[status]}</span>;
}

/** A pill-shaped button: outlined, filled for the main action, or red for one that removes something. */
export function Button({ variant, small, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "fill" | "danger"; small?: boolean }) {
  return <button type="button" className={["btn", variant, small ? "small" : null, className].filter(Boolean).join(" ")} {...props} />;
}

/** The specline mark: a square in the four pastels, and the name. */
export function Mark() {
  return <><i aria-hidden="true" />specline</>;
}

export function PageHead({ title, crumbs, tools, note }: { title: ReactNode; crumbs?: ReactNode; tools?: ReactNode; note?: ReactNode }) {
  return (
    <div className="wrap page-head">
      {crumbs ? <div className="crumbs">{crumbs}</div> : null}
      <div className="page-title">
        <h1>{title}</h1>
        {tools ? <div className="actions">{tools}</div> : null}
      </div>
      {note ? <p>{note}</p> : null}
    </div>
  );
}

/** A page or section that is loading: soft blocks breathe where the content will be. */
export function Loading({ label = "Loading…", inline }: { label?: string; inline?: boolean }) {
  const state = (
    <div className="state" role="status">
      <span className="visually-hidden">{label}</span>
      <div className="skeleton" aria-hidden="true"><i /><i /><i /></div>
    </div>
  );
  return inline ? state : <div className="wrap">{state}</div>;
}

/** Something failed: says so in peach, with the server's message. */
export function Problem({ error, inline }: { error: unknown; inline?: boolean }) {
  const state = (
    <div className="state" data-kind="problem" role="alert">
      <b>Something went wrong.</b> {error instanceof Error ? error.message : String(error)}
    </div>
  );
  return inline ? state : <div className="wrap">{state}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

/** "5 min ago", "Yesterday", "3 Nov". */
export function ago(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** When an agent was last used: "Used 5 min ago", "Used yesterday", "Never used". */
export function usedAgo(iso: string | null): string {
  if (!iso) return "Never used";
  const when = ago(iso);
  return `Used ${when === "Just now" || when === "Yesterday" ? when.toLowerCase() : when}`;
}

/** A small pastel label: "Research", "You", "Invited, not joined yet". */
export function Tag({ tone, children, title }: { tone?: "mint" | "butter" | "lilac" | "sky" | "peach"; children: ReactNode; title?: string }) {
  return <span className="pill" data-tone={tone} title={title}>{children}</span>;
}

/** What an agent says it is doing right now, with a pulsing dot. */
export function LiveActivity({ children }: { children: ReactNode }) {
  return <span className="live"><i aria-hidden="true" />{children}</span>;
}

/** Open comment threads on a document; nothing when there are none. */
export function CommentCount({ count }: { count: number }) {
  if (count <= 0) return null;
  const label = `${count} open comment${count === 1 ? "" : "s"}`;
  return (
    <span className="comment-count" title={label} aria-label={label}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2.5h10a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H8l-3.5 2.5V11.5H3A1.5 1.5 0 0 1 1.5 10V4A1.5 1.5 0 0 1 3 2.5z" /></svg>
      {count}
    </span>
  );
}

/** A choice of a few options as one rounded control. */
export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: ReadonlyArray<{ value: T; label: ReactNode }>; value: T; onChange: (value: T) => void }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

/** A labelled form control with an optional hint under it. */
export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

/** "27 Nov 2026". */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** The small lilac tile that stands for an agent next to its name. */
export function AgentMark() {
  return (
    <span className="agent-mark" aria-hidden="true">
      <svg viewBox="0 0 16 16"><path d="M8 2l1.5 4.5L14 8l-4.5 1.5L8 14l-1.5-4.5L2 8l4.5-1.5z" /></svg>
    </span>
  );
}

export type DocKind = "spec" | "research";
export const KIND_LABEL: Record<DocKind, string> = { spec: "Specification", research: "Research" };

/**
 * What kind of document it is, at a glance: a specification (lilac, a ruled page) or research
 * (butter, a magnifier). With `label` it also says so in words.
 */
export function DocKindBadge({ kind, label }: { kind: DocKind; label?: boolean }) {
  return (
    <span className="doc-kind" data-kind={kind} title={label ? undefined : KIND_LABEL[kind]}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        {kind === "spec" ? (
          <>
            <path d="M4 1.75h5.5L12.5 4.75v9.5H4z" />
            <path d="M9.25 1.75v3.25h3.25M6.25 8h4M6.25 10.75h4" />
          </>
        ) : (
          <>
            <circle cx="7" cy="7" r="4.25" />
            <path d="M10.25 10.25l3.5 3.5M5.25 7.5c.25-1.25 1-2 2.25-2.25" />
          </>
        )}
      </svg>
      {label ? <span>{KIND_LABEL[kind]}</span> : <span className="visually-hidden">{KIND_LABEL[kind]}</span>}
    </span>
  );
}

export type Priority = "low" | "medium" | "high" | "urgent";
export const PRIORITY_LABEL: Record<Priority, string> = { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" };

/** A priority as a small mark: bars that fill with it, urgent in peach. */
export function PriorityBadge({ priority, label }: { priority: Priority; label?: boolean }) {
  const filled = { low: 1, medium: 2, high: 3, urgent: 3 }[priority];
  return (
    <span className="priority" data-priority={priority} title={label ? undefined : `${PRIORITY_LABEL[priority]} priority`}>
      <svg viewBox="0 0 14 14" aria-hidden="true">
        {[0, 1, 2].map((i) => <rect key={i} x={1 + i * 4.5} y={9 - i * 3.5} width="3" height={4 + i * 3.5} rx="1" data-on={i < filled || undefined} />)}
      </svg>
      {label ? <span>{PRIORITY_LABEL[priority]}</span> : <span className="visually-hidden">{PRIORITY_LABEL[priority]} priority</span>}
    </span>
  );
}

/** Whole days from today to a YYYY-MM-DD date, in the reader's time zone: 0 today, negative when past. */
export function daysUntil(day: string, now = new Date()): number {
  const [y, m, d] = day.split("-").map(Number);
  const due = Date.UTC(y!, m! - 1, d!);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due - today) / 86_400_000);
}

/** "Due today", "Due tomorrow", "Due in 3 days", "Due 24 Dec", "2 days overdue". */
export function dueText(day: string, now = new Date()): string {
  const days = daysUntil(day, now);
  if (days < 0) return days === -1 ? "1 day overdue" : `${-days} days overdue`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days < 7) return `Due in ${days} days`;
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y!, m! - 1, d!);
  return `Due ${date.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(y === now.getFullYear() ? {} : { year: "numeric" }) })}`;
}

/** A due date, butter when it is close and peach once it is past. */
export function DueBadge({ day }: { day: string }) {
  const days = daysUntil(day);
  return (
    <span className="due" data-when={days < 0 ? "overdue" : days <= 2 ? "soon" : undefined} title={formatDate(`${day}T12:00:00`)}>
      <svg viewBox="0 0 14 14" aria-hidden="true"><rect x="1.5" y="2.5" width="11" height="10" rx="2" /><path d="M1.5 6h11M4.5 1v3M9.5 1v3" /></svg>
      {dueText(day)}
    </span>
  );
}

/** A tag as a small chip. */
export function TagChip({ children }: { children: ReactNode }) {
  return <span className="tag-chip">{children}</span>;
}
