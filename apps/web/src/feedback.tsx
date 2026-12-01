import type { Feedback, FeedbackKind } from "@specline/contract";
import { ago, Avatar, Button, Dialog, Field, Loading, Problem, Segmented } from "@specline/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { call } from "./api";

const KINDS: ReadonlyArray<{ value: FeedbackKind; label: string }> = [
  { value: "idea", label: "Idea" },
  { value: "problem", label: "Problem" },
  { value: "other", label: "Other" },
];
const PLACEHOLDER: Record<FeedbackKind, string> = {
  idea: "What would make specline better for you?",
  problem: "What went wrong, and what did you expect?",
  other: "What's on your mind?",
};

/** Asks what could be better, from the account menu. It is kept with the page it was sent from; admins read it in Settings. */
export function FeedbackDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [kind, setKind] = useState<FeedbackKind>("idea");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const close = () => {
    onClose();
    // After the dialog has gone, so it does not change under the closing animation.
    setTimeout(() => {
      setSent(false);
      setBody("");
      setError(null);
    }, 250);
  };

  if (sent) {
    return (
      <Dialog open={open} onClose={close} title="Thank you" actions={<Button variant="fill" onClick={close}>Close</Button>}>
        <p className="dialog-text">Your feedback is saved with the page you sent it from. Your workspace's admins read it in Settings.</p>
      </Dialog>
    );
  }
  return (
    <Dialog open={open} onClose={close} title="Send feedback">
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await call((api) => api.feedback.sendFeedback({ payload: { kind, body, page: window.location.pathname } }));
            setSent(true);
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Segmented label="Kind of feedback" options={KINDS} value={kind} onChange={setKind} />
        <Field label="Your feedback">
          <textarea className="input" rows={5} maxLength={5000} required value={body} placeholder={PLACEHOLDER[kind]} onChange={(e) => setBody(e.target.value)} autoFocus />
        </Field>
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        <div className="actions dialog-actions">
          <Button variant="fill" type="submit" disabled={busy || !body.trim()}>{busy ? "Sending…" : "Send"}</Button>
          <Button onClick={close}>Cancel</Button>
        </div>
      </form>
    </Dialog>
  );
}

const KIND_LABEL: Record<FeedbackKind, string> = { idea: "Idea", problem: "Problem", other: "Other" };

/** What the workspace sent, newest first, for admins in Settings. */
export function FeedbackList() {
  const list = useQuery({ queryKey: ["feedback"], queryFn: () => call((api) => api.feedback.listFeedback()) });
  return (
    <section>
      <h2 className="group-title">Feedback</h2>
      {list.isLoading ? <Loading inline /> : null}
      {list.error ? <Problem inline error={list.error} /> : null}
      {list.data && !list.data.length ? <p className="empty">Nobody has sent feedback yet. Anyone can, from their account menu.</p> : null}
      {list.data?.length ? (
        <ul className="feedback-list">
          {list.data.map((f: Feedback) => (
            <li key={f.id}>
              <div className="feedback-head">
                <Avatar seed={f.author.id} size={24} />
                <b>{f.author.name}</b>
                <span className="pill" data-tone={f.kind === "problem" ? "peach" : f.kind === "idea" ? "sky" : undefined}>{KIND_LABEL[f.kind]}</span>
                <small>{ago(f.createdAt)}{f.page ? ` · from ${f.page}` : ""}</small>
              </div>
              <p>{f.body}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
