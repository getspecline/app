import type { DocumentSummary } from "@specline/contract";
import { STATUS_LABEL } from "@specline/ui";

export function documentList(all: readonly DocumentSummary[], query: string, reviewOnly: boolean) {
  const term = query.trim().toLowerCase();
  const matches = all.filter(doc => {
    if (reviewOnly && !doc.waitingForMe) return false;
    return !term || [
      doc.title, doc.slug, doc.summary, doc.owner.name, doc.assignee?.name,
      doc.type === "spec" ? "specification" : "research", STATUS_LABEL[doc.status], ...doc.tags,
    ].some(value => value?.toLowerCase().includes(term));
  });

  // Show the ancestors of each match so filtered results keep their context.
  const byId = new Map(all.map(doc => [doc.id, doc]));
  const visible = new Set<DocumentSummary>();
  for (const match of matches) {
    let item: DocumentSummary | undefined = match;
    while (item && !visible.has(item)) {
      visible.add(item);
      item = item.parentId ? byId.get(item.parentId) : undefined;
    }
  }
  const children = new Map<string | null, DocumentSummary[]>();
  for (const doc of [...visible].sort((a, b) => a.title.localeCompare(b.title))) {
    const parent = doc.parentId && byId.has(doc.parentId) ? doc.parentId : null;
    const siblings = children.get(parent) ?? [];
    siblings.push(doc);
    children.set(parent, siblings);
  }
  const parents = [...children.keys()].filter((id): id is string => id !== null);
  return { matches, children, parents };
}
