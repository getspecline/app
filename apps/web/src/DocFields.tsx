import type { DocumentSummary } from "@specline/contract";
import { Avatar, DueBadge, type Priority, PriorityBadge, Select, type SelectOption } from "@specline/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { call } from "./api";
import { usePeople } from "./comments";
import { useDocuments } from "./documents";
import { useMembership } from "./pages/Layout";

type Fields = { tags?: ReadonlyArray<string>; dueDate?: string | null; priority?: Priority | null; assigneeId?: string | null };

const PRIORITIES: ReadonlyArray<SelectOption<Priority | "none">> = [
  { value: "none", label: "No priority" },
  ...(["urgent", "high", "medium", "low"] as const).map((p) => ({ value: p, label: <PriorityBadge priority={p} label /> })),
];

/** The tag field: chips with a remove button, and a box that adds a tag on Enter or a comma, suggesting the workspace's other tags. */
function TagEditor({ tags, all, busy, onChange }: { tags: ReadonlyArray<string>; all: ReadonlyArray<string>; busy: boolean; onChange: (tags: string[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  // The highlighted suggestion, once the arrow keys pick one; -1 adds what was typed.
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const have = new Set(tags.map((t) => t.toLowerCase()));
  const query = text.trim().toLowerCase();
  const suggestions = all.filter((t) => !have.has(t.toLowerCase()) && t.toLowerCase().includes(query)).slice(0, 6);

  const add = (tag: string) => {
    const clean = tag.trim();
    if (clean && !have.has(clean.toLowerCase())) onChange([...tags, clean]);
    setText("");
    setActive(-1);
  };

  return (
    <span className="tag-editor">
      {tags.map((t) => (
        <span key={t} className="tag-chip">
          {t}
          <button type="button" aria-label={`Remove the tag ${t}`} disabled={busy} onClick={() => onChange(tags.filter((x) => x !== t))}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 5l6 6M11 5l-6 6" /></svg>
          </button>
        </span>
      ))}
      {adding ? (
        <span className="tag-add-box">
          <input
            ref={input}
            className="tag-input"
            autoFocus
            value={text}
            maxLength={32}
            placeholder="Tag"
            aria-label="New tag"
            role="combobox"
            aria-expanded={suggestions.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            onChange={(e) => {
              setText(e.target.value.replace(",", ""));
              setActive(-1);
              if (e.target.value.includes(",")) add(e.target.value.replace(",", ""));
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add(suggestions[active] ?? text);
              } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(-1, Math.min(suggestions.length - 1, a + (e.key === "ArrowDown" ? 1 : -1))));
              } else if (e.key === "Escape") {
                setAdding(false);
                setText("");
              } else if (e.key === "Backspace" && !text && tags.length) {
                onChange(tags.slice(0, -1));
              }
            }}
            onBlur={() => {
              if (text.trim()) add(text);
              setAdding(false);
            }}
          />
          {suggestions.length ? (
            <ul className="tag-suggestions" id={listId} role="listbox" aria-label="Tags in this workspace">
              {suggestions.map((t, i) => (
                // mousedown, not click: the box keeps its focus.
                <li key={t} role="option" aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); add(t); }} onMouseEnter={() => setActive(i)}>{t}</li>
              ))}
            </ul>
          ) : null}
        </span>
      ) : (
        <button type="button" className="field-chip field-add" disabled={busy || tags.length >= 10} onClick={() => setAdding(true)}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9" /></svg>
          Tag
        </button>
      )}
    </span>
  );
}

const DECISION_LABEL = { pending: "waiting for their review", approved: "approved", changes_requested: "asked for changes" } as const;

/**
 * Who reviews the document, as faces marked with where each one stands. The owner or an admin opens
 * the team to add or remove reviewers; everyone else sees who they are.
 */
function ReviewersField({ doc, editable }: { doc: DocumentSummary; editable: boolean }) {
  const queryClient = useQueryClient();
  const people = usePeople();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const ids = doc.reviewers.map((r) => r.id);
  const set = useMutation({
    mutationFn: (reviewers: string[]) => call((api) => api.documents.setReviewers({ params: { id: doc.id }, payload: { reviewers } })),
    onSuccess: (summary) => {
      queryClient.setQueryData<ReadonlyArray<DocumentSummary>>(["documents"], (old) => old?.map((d) => (d.id === summary.id ? summary : d)));
      // A change while in review can approve it, or ask someone new: the page and the reviewers' queues change.
      void queryClient.invalidateQueries();
    },
  });

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const faces = doc.reviewers.length ? (
    <span className="reviewer-faces">
      <span className="field-label">{doc.reviewers.length === 1 ? "Reviewer" : "Reviewers"}</span>
      {doc.reviewers.map((r) => (
        <span key={r.id} className="reviewer-face" data-decision={r.decision ?? undefined} title={`${r.name}${r.decision ? `: ${DECISION_LABEL[r.decision]}` : ""}`}>
          <Avatar seed={r.id} size={22} />
        </span>
      ))}
      {doc.reviewers.length === 1 ? <span className="reviewer-names">{doc.reviewers[0]!.name}</span> : null}
    </span>
  ) : (
    <><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" /><path d="M5.5 8.2l1.8 1.8 3.3-3.6" /></svg>Reviewers</>
  );

  if (!editable) return doc.reviewers.length ? <span className="field-chip field-static">{faces}</span> : null;
  return (
    <span className="field-reviewers" ref={root}>
      <button type="button" className="field-chip" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)} aria-label={`Reviewers: ${doc.reviewers.map((r) => r.name).join(", ") || "none"}. Change`}>
        {faces}
      </button>
      {open ? (
        <div className="reviewer-pick" role="group" aria-label="Reviewers">
          <p>Everyone picked has to approve.</p>
          {(people.data ?? []).map((p) => {
            const on = ids.includes(p.id);
            const decision = doc.reviewers.find((r) => r.id === p.id)?.decision;
            return (
              <label key={p.id}>
                <input
                  type="checkbox"
                  checked={on}
                  disabled={set.isPending}
                  onChange={() => set.mutate(on ? ids.filter((id) => id !== p.id) : [...ids, p.id])}
                />
                <Avatar seed={p.id} size={22} />
                <span>{p.name}</span>
                {decision ? <small data-decision={decision}>{DECISION_LABEL[decision]}</small> : null}
              </label>
            );
          })}
          {set.error ? <p className="error-text" role="alert">{set.error.message}</p> : null}
        </div>
      ) : null}
    </span>
  );
}

const PersonIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.5" r="2.5" /><path d="M3.5 13c.6-2.3 2.4-3.5 4.5-3.5s3.9 1.2 4.5 3.5" /></svg>
);

/** Who works on the document: one person from the workspace, or no one. */
function AssigneeField({ doc, busy, onChange }: { doc: DocumentSummary; busy: boolean; onChange: (id: string | null) => void }) {
  const people = usePeople();
  const options: ReadonlyArray<SelectOption<string>> = [
    { value: "none", label: "No one" },
    ...(people.data ?? []).map((p) => ({ value: p.id, text: p.name, label: <span className="person-option"><Avatar seed={p.id} size={22} />{p.name}</span> })),
  ];
  return (
    <Select
      small
      className="field-assignee"
      label="Assignee"
      value={doc.assignee?.id ?? "none"}
      options={options}
      disabled={busy}
      shown={
        doc.assignee ? (
          <span className="person-option" data-set>
            <span className="field-label">Assignee</span>
            <Avatar seed={doc.assignee.id} size={22} />
            {doc.assignee.name}
          </span>
        ) : (
          <span className="person-option"><PersonIcon />Assignee</span>
        )
      }
      onChange={(id) => onChange(id === "none" ? null : id)}
    />
  );
}

/**
 * A document's status, assignee, reviewers, priority, due date and tags, under its title. Anyone in the
 * workspace changes the assignee, priority, due date and tags in place; the owner or an admin, the
 * reviewers. An unset field shows only as a quiet way to set it.
 */
export function DocFields({ doc, status, children }: { doc: DocumentSummary; status: ReactNode; children?: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const membership = useMembership();
  const manages = membership?.role === "admin" || membership?.memberId === doc.owner.id;
  const queryClient = useQueryClient();
  const documents = useDocuments();
  const dateInput = useRef<HTMLInputElement>(null);
  const all = useMemo(() => {
    const seen = new Map<string, string>();
    for (const d of documents.data ?? []) for (const t of d.tags) if (!seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }, [documents.data]);

  const update = useMutation({
    mutationFn: (fields: Fields) => call((api) => api.documents.updateFields({ params: { id: doc.id }, payload: fields })),
    onSuccess: (summary) => {
      queryClient.setQueryData<ReadonlyArray<DocumentSummary>>(["documents"], (old) => old?.map((d) => (d.id === summary.id ? summary : d)));
      void queryClient.invalidateQueries({ queryKey: ["document", doc.slug] });
    },
  });
  const busy = update.isPending;

  return (
    <>
      <div className="k-meta">
        {children}
        {status}
        <button type="button" className="btn small" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Hide details" : "Details"}
        </button>
      </div>
      {expanded && <div className="doc-fields">
        <AssigneeField doc={doc} busy={busy} onChange={(assigneeId) => update.mutate({ assigneeId })} />
        <ReviewersField doc={doc} editable={manages} />
        <Select
          small
          className="field-priority"
          label="Priority"
          value={doc.priority ?? "none"}
          options={PRIORITIES}
          disabled={busy}
          onChange={(p) => update.mutate({ priority: p === "none" ? null : p })}
        />
        <span className="field-due">
          <button type="button" className="field-chip" disabled={busy} onClick={() => dateInput.current?.showPicker?.()} aria-label={doc.dueDate ? `Due date: change` : "Set a due date"}>
            {doc.dueDate ? <DueBadge day={doc.dueDate} /> : <><svg viewBox="0 0 14 14" aria-hidden="true"><rect x="1.5" y="2.5" width="11" height="10" rx="2" /><path d="M1.5 6h11M4.5 1v3M9.5 1v3" /></svg>Due date</>}
          </button>
          {doc.dueDate ? (
            <button type="button" className="field-clear" aria-label="Clear the due date" disabled={busy} onClick={() => update.mutate({ dueDate: null })}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 5l6 6M11 5l-6 6" /></svg>
            </button>
          ) : null}
          {/* The browser's own date picker, opened from the chip. */}
          <input ref={dateInput} type="date" className="field-date" tabIndex={-1} aria-hidden="true" value={doc.dueDate ?? ""} onChange={(e) => update.mutate({ dueDate: e.target.value || null })} />
        </span>
        <TagEditor tags={doc.tags} all={all} busy={busy} onChange={(tags) => update.mutate({ tags })} />
        {update.error ? <p className="error-text" role="alert">{update.error.message}</p> : null}
      </div>}
    </>
  );
}

