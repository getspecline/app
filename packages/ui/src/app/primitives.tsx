import type { ButtonHTMLAttributes, ReactNode } from "react";

export const STATUS_LABEL = {
  draft: "Draft",
  in_progress: "In progress",
  in_review: "In review",
  approved: "Approved",
  rejected: "Rejected",
} as const;
export type DocStatus = keyof typeof STATUS_LABEL;

/** A document's status as a coloured pill with a dot. */
export function StatusPill({ status, title }: { status: DocStatus; title?: string }) {
  return <span className="status" data-s={status} title={title}>{STATUS_LABEL[status]}</span>;
}

/** A pill-shaped button: outlined, or filled for the main action. */
export function Button({ variant, small, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "fill"; small?: boolean }) {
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

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <div className="wrap state" role="status">{label}</div>;
}

export function Problem({ error }: { error: unknown }) {
  return <div className="wrap state" data-kind="problem" role="alert">{error instanceof Error ? error.message : String(error)}</div>;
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
