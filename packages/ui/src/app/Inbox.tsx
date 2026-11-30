import type { Notification } from "@specline/contract";
import type { ReactNode } from "react";
import { Avatar } from "./Avatar";
import { Menu } from "./Menu";
import { ago } from "./primitives";

const VERB: Record<Notification["kind"], string> = {
  review_requested: "asked you to review",
  approved: "approved",
  changes_requested: "requested changes on",
  rejected: "rejected",
  reopened: "reopened",
  thread_started: "commented on",
  replied: "replied on",
  mentioned: "mentioned you on",
  resolved: "resolved your comment on",
};

/** Who acted: the person, or their agent for them ("Claude Code (for Ada)"). */
export const notificationActor = (n: Notification) => (n.viaAgent ? `${n.clientName ?? "An agent"} (for ${n.actor.name})` : n.actor.name);

/** One plain sentence: "Ada requested changes on Permissioning". */
export const notificationText = (n: Notification) => `${notificationActor(n)} ${VERB[n.kind]} ${n.document.title}`;

/** What one notification shows: the actor's avatar, the sentence, when, and a dot while unread. */
export function NotificationItem({ notification: n }: { notification: Notification }) {
  return (
    <>
      <Avatar seed={n.actor.id} size={28} />
      <span className="inbox-text">
        {notificationActor(n)} {VERB[n.kind]} <b>{n.document.title}</b>{" "}
        <small>{ago(n.createdAt)}{n.readAt ? null : <span className="visually-hidden">, unread</span>}</small>
      </span>
      {n.readAt ? <span /> : <i className="inbox-dot" aria-hidden="true" />}
    </>
  );
}

/**
 * The bell in the top bar: a dot with the unread count, and a popup listing the notifications the
 * app passes as menu items (links, so the app keeps its router).
 */
export function Inbox({ unread, empty, onMarkAllRead, children }: { unread: number; empty: boolean; onMarkAllRead: () => void; children: ReactNode }) {
  const label = unread > 0 ? `Notifications, ${unread} unread` : "Notifications";
  return (
    <Menu
      className="inbox"
      label={label}
      header="Notifications"
      button={
        <>
          <svg className="inbox-bell" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M10 2.5a5 5 0 0 0-5 5v3.2L3.6 13.4a.6.6 0 0 0 .5.9h11.8a.6.6 0 0 0 .5-.9L15 10.7V7.5a5 5 0 0 0-5-5zM8 16a2 2 0 0 0 4 0" />
          </svg>
          {unread > 0 ? <span className="inbox-count" aria-hidden="true">{unread > 9 ? "9+" : unread}</span> : null}
        </>
      }
    >
      {empty ? <p className="inbox-empty">Nothing needs you right now.</p> : children}
      {unread > 0 ? (
        <button type="button" role="menuitem" className="inbox-all" onClick={onMarkAllRead}>
          Mark all read
        </button>
      ) : null}
    </Menu>
  );
}
