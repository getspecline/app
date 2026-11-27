import { type Comment, type CommentThread, type Quote, REACTIONS, type ReactionEmoji } from "@specline/contract";
import { type FormEvent, type KeyboardEvent, type MouseEvent, useState } from "react";
import { Avatar } from "../app/Avatar";
import { ago, Button } from "../app/primitives";

/** What the comments can do; the app wires these to the API. Each rejects with a readable error. */
export interface CommentActions {
  /** Starts a thread on the section, on a quote or the whole section. Resolves to the new thread's id. */
  start: (quote: Quote | null, body: string) => Promise<string>;
  reply: (threadId: string, body: string) => Promise<void>;
  resolve: (threadId: string, resolved: boolean) => Promise<void>;
  react: (commentId: string, emoji: ReactionEmoji) => Promise<void>;
  remove: (commentId: string) => Promise<void>;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const MAX_BODY = 10_000;

/** A small comment bubble, for counts and the section's comment button. */
export const Bubble = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" className="c-bubble">
    <path d="M3 2.5h10a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H7.5L4.5 14v-2.5H3A1.5 1.5 0 0 1 1.5 10V4A1.5 1.5 0 0 1 3 2.5Z" fill="currentColor" />
  </svg>
);

/** A text box with a submit button. Cmd/Ctrl+Enter sends, Escape cancels. Keeps the text when sending fails. */
export function Composer({ label, placeholder, submit, onSubmit, onCancel, autoFocus, compact }: { label: string; placeholder: string; submit: string; onSubmit: (body: string) => Promise<void>; onCancel?: () => void; autoFocus?: boolean; compact?: boolean }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(body.trim());
      setBody("");
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
    if (e.key === "Escape" && onCancel) {
      e.stopPropagation();
      onCancel();
    }
  };
  const open = !compact || body.length > 0 || onCancel;
  return (
    <form className="c-composer" onSubmit={send}>
      <textarea
          aria-label={label}
          className="input"
          rows={open ? 3 : 1}
          maxLength={MAX_BODY}
          placeholder={placeholder}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={onKeyDown}
          autoFocus={autoFocus}
        />
      {open ? (
        <div className="c-actions">
          <Button small variant="fill" type="submit" disabled={busy || !body.trim()}>{busy ? "Sending…" : submit}</Button>
          {onCancel ? <Button small onClick={onCancel}>Cancel</Button> : null}
        </div>
      ) : null}
      {error ? <p className="error-text" role="alert">{error}</p> : null}
    </form>
  );
}

/** The quoted passage a thread is about, or that it is about the whole section. */
export function QuoteLine({ quote, onClick }: { quote: Quote | null; onClick?: () => void }) {
  if (!quote) return <p className="c-on">On the whole section</p>;
  return onClick ? (
    <button type="button" className="c-quote" onClick={onClick} title="Show in the text">{quote.text}</button>
  ) : (
    <p className="c-quote">{quote.text}</p>
  );
}

/** Comments are plain text; only `inline code`, which agents use a lot, is drawn as code. */
const withCode = (body: string) => body.split(/(`[^`\n]+`)/).map((part, i) => (i % 2 ? <code key={i}>{part.slice(1, -1)}</code> : part));

const names = (people: ReadonlyArray<{ name: string }>) => people.map((p) => p.name).join(", ");

function Reactions({ comment, picking, onPick, react }: { comment: Comment; picking: boolean; onPick: (open: boolean) => void; react: (emoji: ReactionEmoji) => void }) {
  if (!comment.reactions.length && !picking) return null;
  return (
    <div className="c-reactions">
      {comment.reactions.map((r) => (
        <button key={r.emoji} type="button" className="c-reaction" aria-pressed={r.mine} title={names(r.people)} aria-label={`${r.emoji} ${r.people.length}: ${names(r.people)}`} onClick={() => react(r.emoji)}>
          <span aria-hidden="true">{r.emoji}</span>
          {r.people.length}
        </button>
      ))}
      {picking ? (
        <span className="c-picker" role="group" aria-label="React">
          {REACTIONS.filter((e) => !comment.reactions.some((r) => r.emoji === e)).map((e) => (
            <button
              key={e}
              type="button"
              aria-label={`React with ${e}`}
              onClick={() => {
                react(e);
                onPick(false);
              }}
            >
              {e}
            </button>
          ))}
        </span>
      ) : null}
    </div>
  );
}

function CommentItem({ comment, full, actions, onError }: { comment: Comment; full: boolean; actions: CommentActions; onError: (e: string | null) => void }) {
  const [picking, setPicking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    onError(null);
    try {
      await task();
    } catch (e) {
      onError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <article className="c-comment">
      <header>
        <Avatar seed={comment.author.id} size={22} />
        <b>{comment.author.name}</b>
        {comment.viaAgent ? <span className="pill c-via">via {comment.clientName ?? "agent"}</span> : null}
        <time dateTime={comment.createdAt} title={new Date(comment.createdAt).toLocaleString()}>{ago(comment.createdAt)}</time>
      </header>
      {comment.deleted ? <p className="c-body c-deleted">Comment deleted</p> : <p className="c-body" data-clamp={full ? undefined : "true"}>{withCode(comment.body)}</p>}
      {comment.deleted ? null : (
        <Reactions comment={comment} picking={full && picking} onPick={setPicking} react={(emoji) => void run(() => actions.react(comment.id, emoji))} />
      )}
      {full && !comment.deleted ? (
        confirming ? (
          <div className="c-confirm" role="group" aria-label="Delete comment">
            <span>Delete this comment?</span>
            <Button small variant="fill" disabled={busy} onClick={() => void run(() => actions.remove(comment.id))}>Delete</Button>
            <Button small onClick={() => setConfirming(false)}>Cancel</Button>
          </div>
        ) : (
          <div className="c-tools">
            <button type="button" aria-expanded={picking} onClick={() => setPicking(!picking)}>React</button>
            {comment.mine ? <button type="button" onClick={() => setConfirming(true)}>Delete</button> : null}
          </div>
        )
      ) : null}
    </article>
  );
}

/**
 * One thread as a card. Folded, it shows the first comment and how many replies follow; focused, every
 * comment with reactions, a reply box and Resolve or Reopen.
 */
export function ThreadCard({ thread, focused, actions, onFocus, onShowPassage }: { thread: CommentThread; focused: boolean; actions: CommentActions; onFocus: () => void; onShowPassage?: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [first, ...replies] = thread.comments;
  const shown = focused ? thread.comments : first ? [first] : [];
  const resolve = async (resolved: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await actions.resolve(thread.id, resolved);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  // A click anywhere on a folded card opens it, except on its own controls.
  const onClick = (e: MouseEvent) => {
    if (!focused && !(e.target as Element).closest("button, a, textarea")) onFocus();
  };
  return (
    <section className="c-thread" data-focused={focused || undefined} data-resolved={thread.resolved ? true : undefined} aria-label={`Comment by ${first?.author.name ?? "someone"}`} onClick={onClick}>
      <div className="c-where">
        {thread.part === null ? (
          <p className="c-on c-general">{thread.review ? `Changes requested by ${thread.review.reviewer.name}` : "On the whole spec"}</p>
        ) : (
          <QuoteLine quote={thread.quote} onClick={thread.quote && !thread.outdated ? onShowPassage : undefined} />
        )}
        {thread.outdated ? (
          <span className="pill c-outdated" title={thread.sectionTitle === null ? "This section is not in the revision you are reading" : "The quoted text is not in the revision you are reading"}>
            {thread.sectionTitle === null ? "Section removed" : "Outdated"}
          </span>
        ) : null}
      </div>
      {shown.map((c) => <CommentItem key={c.id} comment={c} full={focused} actions={actions} onError={setError} />)}
      {!focused && replies.length ? (
        <button type="button" className="c-more" onClick={onFocus}>{replies.length} {replies.length === 1 ? "reply" : "replies"}</button>
      ) : null}
      {thread.resolved ? <p className="c-resolved">Resolved by {thread.resolved.by.name}, {ago(thread.resolved.at).toLowerCase()}</p> : null}
      {focused ? (
        <>
          {thread.resolved ? null : <Composer compact label="Reply" placeholder="Reply…" submit="Reply" onSubmit={(body) => actions.reply(thread.id, body)} />}
          {thread.resolved || thread.canResolve ? (
            <div className="c-actions c-end">
              {thread.resolved ? (
                <Button small disabled={busy} onClick={() => void resolve(false)}>Reopen</Button>
              ) : (
                <Button small disabled={busy} onClick={() => void resolve(true)}>Resolve</Button>
              )}
            </div>
          ) : null}
        </>
      ) : null}
      {error ? <p className="error-text" role="alert">{error}</p> : null}
    </section>
  );
}
