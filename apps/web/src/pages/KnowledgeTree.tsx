import { ListUpdated } from "../ListUpdated";
import { ListSearch } from "./ListSearch";
import type { KnowledgeItem } from "@specline/contract";
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Problem } from "@specline/ui";
import { call } from "../api";
import { useWorkspaceSlug } from "../workspace";
import { knowledgeTree } from "./treeModel";

export function useKnowledgeList() {
  const workspace = useWorkspaceSlug();
  return useQuery({
    queryKey: ["knowledge", workspace],
    queryFn: () => call(api => api.documents.knowledgeList()),
    refetchInterval: 10000,
  });
}

export function KnowledgeTree({ items, current, filter = "", onFilter }: {
  items: readonly KnowledgeItem[];
  current?: string;
  filter?: string;
  onFilter?: (value: string) => void;
}) {
  const workspace = useWorkspaceSlug();
  const cache = useQueryClient();
  const tree = knowledgeTree(items);
  const [closed, setClosed] = useState(() => {
    const open = new Set(current ? tree.ancestors(current).map(a => a.slug).concat(current) : []);
    return new Set(items.filter(item => !open.has(item.slug) && (current || item.parentSlug)).map(item => item.slug));
  });
  const parents = items.filter(item => tree.children.has(item.slug));
  const allOpen = parents.every(item => !closed.has(item.slug));
  const path = current ? tree.ancestors(current).map(a => a.slug).join("/") : "";
  useEffect(() => {
    if (!current) return;
    setClosed(prev => {
      const next = new Set(prev);
      for (const slug of path.split("/")) next.delete(slug);
      next.delete(current);
      return next;
    });
  }, [path, current]);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (current) container.current?.querySelector(".k-node[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [current, path, closed]);
  const [organizing, setOrganizing] = useState(false);
  const [drag, setDrag] = useState<string>();
  const [target, setTarget] = useState<string | null>();
  const visible = filter.trim() ? tree.search(filter) : null;
  const move = useMutation({
    mutationFn: ({ item, parentSlug }: { item: KnowledgeItem; parentSlug: string | null }) =>
      call(api => api.documents.knowledgeMove({ params: { slug: item.slug }, payload: { parentSlug, expectedParentSlug: item.parentSlug } })),
    onSuccess: ({ parentSlug }) => {
      if (parentSlug) setClosed(prev => {
        const next = new Set(prev);
        next.delete(parentSlug);
        for (const a of tree.ancestors(parentSlug)) next.delete(a.slug);
        return next;
      });
    },
    onSettled: () => cache.invalidateQueries({ queryKey: ["knowledge", workspace], exact: true }),
  });
  const allowed = (item: KnowledgeItem, parent: string | null) =>
    parent !== item.slug && parent !== item.parentSlug && (!parent || !tree.ancestors(parent).some(a => a.slug === item.slug));

  function dropZone(parent: string | null) {
    const item = drag && tree.bySlug.get(drag);
    if (!item || !allowed(item, parent)) return {};
    return {
      "data-target": target === parent || undefined,
      onDragOver: (e: DragEvent) => { e.preventDefault(); setTarget(parent); },
      onDragLeave: () => setTarget(undefined),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        setTarget(undefined);
        setDrag(undefined);
        move.mutate({ item, parentSlug: parent });
      },
    };
  }
  function branch(parent: string | null): ReactNode {
    return tree.children.get(parent)?.map(item => {
      const { slug, title } = item;
      if (visible && !visible.has(slug)) return null;
      const childCount = tree.children.get(slug)?.filter(child => !visible || visible.has(child.slug)).length ?? 0;
      const expandable = childCount > 0;
      const expanded = visible !== null || !closed.has(slug);
      return (
        <li key={slug}>
          <div className="k-node" aria-current={current === slug ? "page" : undefined}
            draggable={!current && !move.isPending}
            onDragStart={e => { e.dataTransfer.setData("text/plain", slug); setDrag(slug); }}
            onDragEnd={() => { setDrag(undefined); setTarget(undefined); }}
            {...dropZone(slug)}>
            {expandable ? (
              <button type="button" className="k-toggle" aria-label={title} aria-expanded={expanded} disabled={!!visible}
                onClick={() => setClosed(prev => {
                  const next = new Set(prev);
                  if (next.has(slug)) next.delete(slug);
                  else next.add(slug);
                  return next;
                })}>
                <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.7" />
                </svg>
              </button>
            ) : <span className="k-leaf" aria-hidden="true" />}
            <Link draggable={false} to="/$workspace/knowledge/$slug" params={{ workspace, slug }}>
              {!current && <svg className="k-entry-icon" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                <path d={tree.children.has(slug)
                  ? "M2 5a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM2 8h16"
                  : "M5 2h7l4 4v12H4V2h1m6 0v5h5M7 10h6m-6 3h4"} />
              </svg>}
              <span>{title}</span>
              {!current && expandable && <span className="k-count">{childCount}</span>}
              {!current && !organizing && <ListUpdated at={item.updatedAt} />}
            </Link>
            {!current && organizing && (
              <MoveEntry item={item} items={items} allowed={allowed} disabled={move.isPending}
                onMove={parentSlug => move.mutate({ item, parentSlug })} />
            )}
          </div>
          {expandable && (
            <div className="k-branch" data-open={expanded} inert={!expanded}>
              <ul>{branch(slug)}</ul>
            </div>
          )}
        </li>
      );
    });
  }

  return (
    <div ref={container} className={current ? "k-tree compact" : "k-tree"}>
      {onFilter && (
        <div className="k-tools">
          <ListSearch label="Search knowledge" placeholder="Find an entry…" value={filter} onChange={onFilter} />
          {items.length > 1 && (
            <button type="button" aria-pressed={organizing} onClick={() => setOrganizing(!organizing)}>
              {organizing ? "Done" : "Organize"}
            </button>
          )}
          {!visible && parents.length > 0 && (
            <button type="button" onClick={() => setClosed(allOpen ? new Set(parents.map(item => item.slug)) : new Set())}>
              {allOpen ? "Collapse all" : "Expand all"}
            </button>
          )}
        </div>
      )}
      {visible?.size === 0 && <p>No matching entries.</p>}
      {move.error && <Problem error={move.error} inline />}
      {drag && tree.bySlug.get(drag)?.parentSlug && <div className="k-root-drop" {...dropZone(null)}>Move to top level</div>}
      {visible?.size !== 0 && <ul>{branch(null)}</ul>}
    </div>
  );
}

function MoveEntry({ item, items, allowed, disabled, onMove }: {
  item: KnowledgeItem;
  items: readonly KnowledgeItem[];
  allowed: (item: KnowledgeItem, parent: string | null) => boolean;
  disabled: boolean;
  onMove: (parent: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <label className="k-move" title="Move entry">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M2 3v7h11m-4-4 4 4-4 4" />
      </svg>
      <select aria-label={"Move " + item.title} value="" disabled={disabled}
        onFocus={() => setOpen(true)} onPointerDown={() => setOpen(true)} onBlur={() => setOpen(false)}
        onChange={event => onMove(event.target.value === "/" ? null : event.target.value)}>
        <option value="" disabled>Move under…</option>
        {allowed(item, null) && <option value="/">Top level</option>}
        {open && items.filter(p => allowed(item, p.slug)).map(p => (
          <option value={p.slug} key={p.slug}>{p.title} · KN-{String(p.number).padStart(3, "0")}</option>
        ))}
      </select>
    </label>
  );
}
