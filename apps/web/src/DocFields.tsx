import type { DocumentSummary } from "@specline/contract";
import { DueBadge, type Priority, PriorityBadge, Select, type SelectOption } from "@specline/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, useRef, useState } from "react";
import { call } from "./api";
import { useDocuments } from "./documents";

type Fields = { tags?: ReadonlyArray<string>; dueDate?: string | null; priority?: Priority | null };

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

/**
 * A document's priority, due date and tags, under its title. Anyone in the workspace changes them in
 * place; an unset field shows only as a quiet way to set it.
 */
export function DocFields({ doc }: { doc: DocumentSummary }) {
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
    <div className="doc-fields">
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
    </div>
  );
}

