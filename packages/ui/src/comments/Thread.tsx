import { type Comment, type CommentThread, type Quote, REACTIONS, type ReactionEmoji, splitMentions } from "@specline/contract";
import { createContext, type FormEvent, Fragment, type KeyboardEvent, type MouseEvent, useContext, useId, useLayoutEffect, useRef, useState } from "react";
import { Avatar } from "../app/Avatar";
import { ago, Button } from "../app/primitives";
import { revealInBox } from "./dom";
import { encodeMentions, insertMention, justPicked, matchPeople, mentionAt, type MentionPerson, type MentionQuery } from "./mentions";

/** What the comments can do; the app wires these to the API. Each rejects with a readable error. */
export interface CommentActions {
  /** Starts a thread on the section, on a quote or the whole section. Resolves to the new thread's id. */
  start: (quote: Quote | null, body: string) => Promise<string>;
  /** Starts a general thread, on the whole spec. Without it, only sections and passages can be commented on. */
  startGeneral?: (body: string) => Promise<string>;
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

/** Who can be mentioned in a comment. Empty by default: then typing "@" offers nothing. */
export const MentionPeople = createContext<ReadonlyArray<MentionPerson>>([]);

/**
 * A text box with a submit button. Cmd/Ctrl+Enter sends, Escape cancels. Keeps the text when sending fails.
 * Typing "@" offers people to mention; a picked "@Name" is sent as their token.
 */
export function Composer({ label, placeholder, submit, onSubmit, onCancel, autoFocus, compact }: { label: string; placeholder: string; submit: string; onSubmit: (body: string) => Promise<void>; onCancel?: () => void; autoFocus?: boolean; compact?: boolean }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const people = useContext(MentionPeople);
  const field = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  /** Everyone picked so far; names still in the text become tokens on send. */
  const [picked, setPicked] = useState<ReadonlyArray<MentionPerson>>([]);
  const [mention, setMention] = useState<MentionQuery | null>(null);
  const [active, setActive] = useState(0);
  const options = mention ? matchPeople(people, mention.query) : [];
  /** Where the caret goes once React has written a picked name into the text box. */
  const caretTo = useRef<number | null>(null);
  useLayoutEffect(() => {
    const at = caretTo.current;
    if (at === null) return;
    caretTo.current = null;
    field.current?.setSelectionRange(at, at);
  }, [body]);

  /** The "@" whose list Escape closed; it stays closed until another one is typed. */
  const dismissed = useRef<number | null>(null);
  /** Where the last pick was made, and who. */
  const lastPick = useRef<{ start: number; name: string } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const listOpen = options.length > 0;
  // In a short or scrolled card or panel the list can open below its edge; bring it into view there,
  // without scrolling the page, which would move the passage the card is placed by.
  useLayoutEffect(() => {
    if (listOpen && list.current) revealInBox(list.current);
  }, [listOpen]);

  const track = (el: HTMLTextAreaElement) => {
    let at = mentionAt(el.value, el.selectionStart);
    // Just after a picked "@Ana ", a longer "Ana Silva" would still match; that mention is done.
    if (at && justPicked(at, lastPick.current)) at = null;
    if (at && at.start === dismissed.current) at = null;
    else dismissed.current = null;
    // The caret is reported again after keys that did not move it; the highlight must survive that.
    if (at?.start === mention?.start && at?.query === mention?.query) return;
    setMention(at);
    setActive(0);
  };
  const pick = (person: MentionPerson) => {
    const el = field.current;
    if (!el || !mention) return;
    const next = insertMention(body, mention, el.selectionStart, person);
    caretTo.current = next.caret;
    lastPick.current = { start: mention.start, name: person.name };
    setBody(next.text);
    setPicked((before) => [...before.filter((p) => p.id !== person.id), person]);
    setMention(null);
  };
  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      // A mention is longer as sent than as typed.
      const sent = encodeMentions(body.trim(), picked);
      if (sent.length > MAX_BODY) throw new Error(`A comment can be at most ${MAX_BODY} characters, and each mention counts for about 40. Shorten it a little.`);
      await onSubmit(sent);
      setBody("");
      setPicked([]);
      lastPick.current = null;
      setMention(null);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // With the list open, the keys work the list: Escape closes it without cancelling, Enter picks instead of a new line.
    // 229: Safari reports the Enter that ends a composition (Japanese, say) as not composing.
    if (options.length && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setActive((active + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
        return;
      }
      if ((e.key === "Enter" && !e.metaKey && !e.ctrlKey) || (e.key === "Tab" && !e.shiftKey)) {
        e.preventDefault();
        pick(options[active] ?? options[0]!);
        return;
      }
      if (e.key === "Escape") {
        e.stopPropagation();
        dismissed.current = mention?.start ?? null;
        setMention(null);
        return;
      }
    }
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
          ref={field}
          aria-label={label}
          className="input"
          rows={open ? 3 : 1}
          maxLength={MAX_BODY}
          placeholder={placeholder}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            track(e.target);
          }}
          onSelect={(e) => track(e.currentTarget)}
          onBlur={() => setMention(null)}
          onKeyDown={onKeyDown}
          autoFocus={autoFocus}
          aria-autocomplete="list"
          aria-controls={options.length ? listId : undefined}
          aria-activedescendant={options.length ? `${listId}-${active}` : undefined}
        />
      {options.length ? (
        <ul ref={list} className="c-mentions" id={listId} role="listbox" aria-label="People to mention">
          {options.map((p, i) => (
            // mousedown, not click: the text box keeps its focus and caret.
            <li
              key={p.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(p);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <Avatar seed={p.id} size={20} />
              {p.name}
            </li>
          ))}
        </ul>
      ) : null}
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

/** Comments are plain text; only `inline code`, which agents use a lot, and mentions are drawn. */
const drawBody = (body: string, mentions: Comment["mentions"]) =>
  body.split(/(`[^`\n]+`)/).map((part, i) =>
    i % 2 ? (
      <code key={i}>{part.slice(1, -1)}</code>
    ) : (
      <Fragment key={i}>
        {splitMentions(part).map((piece, j) =>
          "text" in piece ? piece.text : <span key={j} className="c-mention">@{mentions.find((p) => p.id === piece.mention)?.name ?? "someone"}</span>,
        )}
      </Fragment>
    ),
  );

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
      {comment.deleted ? <p className="c-body c-deleted">Comment deleted</p> : <p className="c-body" data-clamp={full ? undefined : "true"}>{drawBody(comment.body, comment.mentions)}</p>}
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
