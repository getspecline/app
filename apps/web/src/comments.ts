import type { CommentThread, Part, Reaction } from "@specline/contract";
import type { CommentActions } from "@specline/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { call } from "./api";

type Threads = ReadonlyArray<CommentThread>;

const key = (documentId: string, revision: number) => ["threads", documentId, revision] as const;

/**
 * Every thread on a document, with `outdated` computed against the revision being read. Refetched on
 * window focus and every 20 seconds, so teammates' and agents' comments show up without a reload.
 */
export const useThreads = (documentId: string | undefined, revision: number | undefined) =>
  useQuery({
    queryKey: key(documentId ?? "", revision ?? 0),
    queryFn: () => call((api) => api.comments.listThreads({ params: { id: documentId! }, query: { revision: String(revision) } })),
    enabled: documentId !== undefined && revision !== undefined,
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });

/** Who can be mentioned: the workspace's active people. Rarely changes, so it is fetched once and kept. */
export const usePeople = () => useQuery({ queryKey: ["people"], queryFn: () => call((api) => api.comments.listPeople()), staleTime: 5 * 60_000 });

/** Flips the current member's reaction, so the pill changes before the server answers. */
const flip = (reactions: ReadonlyArray<Reaction>, emoji: Reaction["emoji"]): Reaction[] => {
  const found = reactions.find((r) => r.emoji === emoji);
  if (!found) return [...reactions, { emoji, people: [{ id: "me", name: "You" }], mine: true }];
  if (!found.mine) return reactions.map((r) => (r === found ? { ...r, mine: true, people: [...r.people, { id: "me", name: "You" }] } : r));
  const people = found.people.slice(0, -1);
  return people.length ? reactions.map((r) => (r === found ? { ...r, mine: false, people } : r)) : reactions.filter((r) => r !== found);
};

/** The comment actions for one section of the revision being read. Each updates the cached threads, then refetches. */
export function useCommentActions(documentId: string, revision: number, part: Part, section: string): CommentActions {
  const queryClient = useQueryClient();
  return useMemo(() => {
    const k = key(documentId, revision);
    const update = (change: (threads: Threads) => Threads) => queryClient.setQueryData<Threads>(k, (old) => (old ? change(old) : old));
    const refresh = (counts = false) => {
      void queryClient.invalidateQueries({ queryKey: ["threads", documentId] });
      // The specs list shows open comments per document.
      if (counts) void queryClient.invalidateQueries({ queryKey: ["documents"] });
    };
    const mapComments = (change: (c: CommentThread["comments"][number]) => CommentThread["comments"][number]) => (threads: Threads) =>
      threads.map((t) => ({ ...t, comments: t.comments.map(change) }));

    return {
      start: async (quote, body) => {
        const thread = await call((api) => api.comments.startThread({ params: { id: documentId }, payload: { revision, part, section, body, ...(quote ? { quote } : {}) } }));
        update((threads) => [...threads, thread]);
        refresh(true);
        return thread.id;
      },
      startGeneral: async (body) => {
        const thread = await call((api) => api.comments.startThread({ params: { id: documentId }, payload: { revision, part: null, body } }));
        update((threads) => [...threads, thread]);
        refresh(true);
        return thread.id;
      },
      reply: async (threadId, body) => {
        const comment = await call((api) => api.comments.reply({ params: { id: threadId }, payload: { body } }));
        update((threads) => threads.map((t) => (t.id === threadId ? { ...t, comments: [...t.comments, comment] } : t)));
        refresh();
      },
      resolve: async (threadId, resolved) => {
        const result = await call((api) => api.comments.setResolved({ params: { id: threadId }, payload: { resolved } }));
        update((threads) => threads.map((t) => (t.id === threadId ? { ...t, resolved: result.resolved } : t)));
        refresh(true);
      },
      react: async (commentId, emoji) => {
        update(mapComments((c) => (c.id === commentId ? { ...c, reactions: flip(c.reactions, emoji) } : c)));
        try {
          const { reactions } = await call((api) => api.comments.toggleReaction({ params: { id: commentId }, payload: { emoji } }));
          update(mapComments((c) => (c.id === commentId ? { ...c, reactions } : c)));
        } finally {
          refresh();
        }
      },
      remove: async (commentId) => {
        const { threadDeleted } = await call((api) => api.comments.deleteComment({ params: { id: commentId } }));
        update((threads) =>
          threadDeleted
            ? threads.filter((t) => !t.comments.some((c) => c.id === commentId))
            : threads.map((t) => ({
                ...t,
                comments: t.comments.flatMap((c) => (c.id !== commentId ? [c] : c === t.comments[0] ? [{ ...c, body: "", mentions: [], deleted: true, reactions: [] }] : [])),
              })),
        );
        refresh(true);
      },
    };
  }, [queryClient, documentId, revision, part, section]);
}
