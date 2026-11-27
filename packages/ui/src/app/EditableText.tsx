import { useEffect, useRef, useState } from "react";

/**
 * A name that becomes a text field when you choose to rename it. Enter saves, Escape cancels.
 * `onSave` rejects with a readable message to keep the field open and show it.
 */
export function EditableText({ value, label, maxLength, onSave }: { value: string; label: string; maxLength?: number; onSave: (next: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const renameButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  const stop = () => {
    setEditing(false);
    setError(null);
    requestAnimationFrame(() => renameButton.current?.focus());
  };
  const save = async () => {
    const next = draft.trim();
    if (next === value) return stop();
    setBusy(true);
    setError(null);
    try {
      await onSave(next);
      stop();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!editing) {
    return (
      <span className="editable">
        <b>{value}</b>
        <button
          ref={renameButton}
          type="button"
          className="icon-button"
          aria-label={`Rename ${label}`}
          title="Rename"
          onClick={() => {
            setDraft(value);
            setEditing(true);
          }}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.5 2.5l3 3L6 13H3v-3z" /></svg>
        </button>
      </span>
    );
  }
  return (
    <form
      className="editable editing"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <input
        ref={input}
        className="input"
        aria-label={`New name for ${label}`}
        value={draft}
        maxLength={maxLength}
        required
        disabled={busy}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            stop();
          }
        }}
      />
      <button type="submit" className="btn small fill" disabled={busy || !draft.trim()}>Save</button>
      <button type="button" className="btn small" onClick={stop}>Cancel</button>
      {error ? <span className="error-text" role="alert">{error}</span> : null}
    </form>
  );
}
