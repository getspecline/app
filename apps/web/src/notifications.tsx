import type { Inbox as InboxData, Notification } from "@specline/contract";
import { Inbox, NotificationItem } from "@specline/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { call } from "./api";
import { useWorkspaceSlug } from "./workspace";

const key = ["notifications"] as const;

/** The signed-in member's notifications, checked every 30 seconds and when the window regains focus. */
const useNotifications = () =>
  useQuery({
    queryKey: key,
    queryFn: () => call((api) => api.notifications.listNotifications()),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

/** The bell in the top bar. Opening a notification marks it read and goes to the spec, at the thread when there is one. */
export function NotificationsBell() {
  const inbox = useNotifications();
  const workspace = useWorkspaceSlug();
  const queryClient = useQueryClient();
  const list = inbox.data?.notifications ?? [];

  const markRead = (change: (n: Notification) => boolean, run: () => Promise<{ unread: number }>) => {
    const now = new Date().toISOString();
    queryClient.setQueryData<InboxData>(key, (old) =>
      old && {
        notifications: old.notifications.map((n) => (!n.readAt && change(n) ? { ...n, readAt: now } : n)),
        unread: Math.max(0, old.unread - old.notifications.filter((n) => !n.readAt && change(n)).length),
      },
    );
    void run().finally(() => queryClient.invalidateQueries({ queryKey: key }));
  };

  return (
    <Inbox
      unread={inbox.data?.unread ?? 0}
      empty={list.length === 0}
      onMarkAllRead={() => markRead(() => true, () => call((api) => api.notifications.markAllNotificationsRead()))}
    >
      {list.map((n) => (
        <Link
          key={n.id}
          role="menuitem"
          className="inbox-item"
          data-read={n.readAt ? "" : undefined}
          to="/$workspace/specs/$slug"
          params={{ workspace, slug: n.document.slug }}
          search={n.threadId ? { thread: n.threadId } : {}}
          onClick={() => {
            if (!n.readAt) markRead((m) => m.id === n.id, () => call((api) => api.notifications.markNotificationRead({ params: { id: n.id } })));
          }}
        >
          <NotificationItem notification={n} />
        </Link>
      ))}
    </Inbox>
  );
}
