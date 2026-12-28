import type { KnowledgeItem } from "@specline/contract";

export function knowledgeTree(items: readonly KnowledgeItem[]) {
  const bySlug = new Map(items.map(item => [item.slug, item]));
  const children = new Map<string | null, KnowledgeItem[]>();
  for (const item of items) {
    const siblings = children.get(item.parentSlug) ?? [];
    siblings.push(item);
    children.set(item.parentSlug, siblings);
  }
  function ancestors(slug: string) {
    const path: KnowledgeItem[] = [];
    let parent = bySlug.get(slug)?.parentSlug;
    while (parent) {
      const item = bySlug.get(parent);
      if (!item) break;
      path.unshift(item);
      parent = item.parentSlug;
    }
    return path;
  }
  function search(query: string) {
    const visible = new Set<string>();
    for (const item of items) {
      const text = `KN-${String(item.number).padStart(3, "0")} ${item.title} ${item.slug} ${item.kind}`;
      if (!text.toLowerCase().includes(query.trim().toLowerCase())) continue;
      visible.add(item.slug);
      for (const parent of ancestors(item.slug)) visible.add(parent.slug);
    }
    return visible;
  }
  function related(slug: string) {
    const links = new Set(bySlug.get(slug)?.relatedSlugs);
    return items.filter(item => links.has(item.slug) || item.relatedSlugs.includes(slug));
  }
  return { children, ancestors, search, related, bySlug };
}
