import { STATUS_WORDS } from "@specline/contract";
import type { Element, ElementContent, Root, RootContent, Text } from "hast";
import { visit } from "unist-util-visit";

export interface SpeclineOptions {
  /** Rewrites an image address, so the showcase can show sample pictures for `/files/example-*`. */
  resolveImage?: (src: string) => string;
}

const CALLOUT = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/;
const STATUS = new Set<string>(STATUS_WORDS);

type Child = ElementContent;
const isElement = (node: RootContent | Child | undefined, tag?: string): node is Element => node?.type === "element" && (!tag || node.tagName === tag);
export const textOf = (node: RootContent | Child): string =>
  node.type === "text" ? node.value : node.type === "element" ? node.children.map(textOf).join("") : "";
const isBlank = (node: Child) => (node.type === "text" && !node.value.trim()) || isElement(node, "br");
const el = (tagName: string, properties: Element["properties"], children: Child[] = []): Element => ({ type: "element", tagName, properties, children });
const txt = (value: string): Text => ({ type: "text", value });
const classes = (node: Element) => (node.properties.className as string[] | undefined) ?? [];
const hasClass = (node: RootContent | Child, name: string) => isElement(node) && classes(node).includes(name);
export const slug = (text: string) => text.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** A table's heading cells and body rows, each as cells. */
function readTable(table: Element) {
  const section = (tag: string) => table.children.find((c): c is Element => isElement(c, tag));
  const rows = (s: Element | undefined) => (s?.children ?? []).filter((c): c is Element => isElement(c, "tr"));
  const cells = (tr: Element) => tr.children.filter((c): c is Element => isElement(c, "th") || isElement(c, "td"));
  const head = rows(section("thead"))[0];
  return { head: head ? cells(head) : [], body: rows(section("tbody")).map(cells) };
}
const trim = (children: Child[]) => {
  const out = [...children];
  while (out[0] && isBlank(out[0])) out.shift();
  while (out.at(-1) && isBlank(out.at(-1)!)) out.pop();
  return out;
};

/**
 * Questions and decisions: a table with Question and Status columns becomes one card per row, open
 * ones loud. Optional columns: Area (groups the cards), Decision, Not chosen, Blocks, Until answered.
 */
function decisionCards(table: Element): Child[] | null {
  const { head, body } = readTable(table);
  const names = head.map((c) => textOf(c).trim().toLowerCase());
  if (!names.includes("question") || !names.includes("status")) return null;
  const cell = (row: Element[], name: string) => (names.indexOf(name) >= 0 ? trim(row[names.indexOf(name)]?.children ?? []) : []);
  const cards = body.map((row) => {
    const status = textOf(row[names.indexOf("status")]!).trim();
    const open = status === "Open";
    const not = cell(row, "not chosen");
    const facts = [["Blocks", cell(row, "blocks")], ["Until answered", cell(row, "until answered")]] as const;
    const card = el("article", { className: ["q"], dataS: status.toLowerCase() }, [
      el("header", {}, [el("span", { className: ["qid"] }, cell(row, "#")), ...(open ? [el("span", { className: ["pill"], dataS: "open", dataCommentSkip: "true" }, [txt("Open")])] : [])]),
      el("h4", {}, cell(row, "question")),
      el("p", {}, cell(row, "decision")),
      ...(not.length ? [el("p", { className: ["not"] }, [el("b", { dataCommentSkip: "true" }, [txt("Not chosen")]), ...not])] : []),
      ...(facts.some(([, v]) => v.length)
        ? [el("dl", {}, facts.filter(([, v]) => v.length).map(([label, v]) => el("div", {}, [el("dt", { dataCommentSkip: "true" }, [txt(label)]), el("dd", {}, [...v])])))]
        : []),
    ]);
    return { area: cell(row, "area").map(textOf).join("").trim(), open, card };
  });
  const groups = new Map<string, typeof cards>();
  for (const c of cards) groups.set(c.area, [...(groups.get(c.area) ?? []), c]);
  return [...groups].flatMap(([area, group]) => [
    ...(area ? [el("h3", { className: ["q-area"] }, [txt(area), el("span", { dataCommentSkip: "true" }, [txt(String(group.length))])])] : []),
    el("div", { className: ["qgrid"], dataOpen: String(group.every((c) => c.open)) }, group.map((c) => c.card)),
  ]);
}

/** Before and after: a three-column table whose first heading is empty. */
function compareTable(table: Element): Child[] | null {
  const { head, body } = readTable(table);
  if (head.length !== 3 || textOf(head[0]!).trim() !== "") return null;
  return [
    el("div", { className: ["compare"] }, [
      el("div", { className: ["cmp-head"] }, [el("span", {}), el("span", {}, head[1]!.children), el("span", {}), el("span", {}, head[2]!.children)]),
      ...body.map((row) =>
        el("div", { className: ["cmp-row"] }, [
          el("b", {}, row[0]?.children ?? []),
          el("div", { className: ["was"] }, row[1]?.children ?? []),
          el("i", { ariaHidden: "true" }, [txt("→")]),
          el("div", { className: ["now"] }, row[2]?.children ?? []),
        ]),
      ),
    ]),
  ];
}

/** A long table whose first column repeats (Area, Table…) becomes one tab per value. */
function groupedTable(table: Element): Element | null {
  const { head, body } = readTable(table);
  if (body.length < 12) return null;
  const keys = [...new Set(body.map((r) => textOf(r[0]!).trim()))];
  if (keys.length < 3 || keys.length > body.length / 2) return null;
  const thead = el("thead", {}, [el("tr", {}, head.slice(1).map((c) => el("th", {}, c.children)))]);
  const panels = keys.map((key) =>
    el("div", { className: ["table-scroll"] }, [
      el("table", {}, [structuredClone(thead), el("tbody", {}, body.filter((r) => textOf(r[0]!).trim() === key).map((r) => el("tr", {}, r.slice(1).map((c) => el("td", {}, c.children)))))]),
    ]),
  );
  return el("div", { className: ["viewer-block"], dataLabels: JSON.stringify(keys) }, panels);
}

/** Cards: a list in which every item starts with a bold lead. A numbered list keeps its numbers. */
function cardList(list: Element): Element | null {
  const items = list.children.filter((c): c is Element => isElement(c, "li"));
  // A loose list wraps each item in paragraphs; the lead is the first paragraph's first child.
  const inline = (li: Element): Child[] => {
    const first = trim(li.children)[0];
    return isElement(first, "p") ? [...first.children, ...trim(li.children).slice(1)] : trim(li.children);
  };
  if (items.length < 2 || !items.every((li) => isElement(inline(li)[0], "strong"))) return null;
  const numbered = list.tagName === "ol";
  const n = items.length;
  const cols = n <= 5 ? n : n % 4 === 0 ? 4 : n % 3 === 0 ? 3 : 4;
  return el(
    "div",
    { className: ["cards"], dataCols: cols },
    items.map((li, i) => {
      const [lead, ...rest] = inline(li) as [Element, ...Child[]];
      const title = structuredClone(lead.children);
      const last = title.at(-1);
      if (last?.type === "text") last.value = last.value.replace(/:\s*$/, "");
      const body = structuredClone(rest);
      const head = body[0];
      // The first letter is capitalised in CSS, so the text stays as written and quotes of it match the Markdown.
      if (head?.type === "text") head.value = head.value.replace(/^\s*:?\s*/, "");
      return el("article", {}, [...(numbered ? [el("span", { className: ["num"], dataCommentSkip: "true" }, [txt(String(i + 1))])] : []), el("h4", {}, title), el("p", {}, body)]);
    }),
  );
}

/** "Proposed · Team members · desktop" → "Team members". */
const screenName = (caption: string) =>
  caption
    .replace(/^(Proposed|Existing)\s*·\s*/i, "")
    .replace(/\s*·\s*(desktop|mobile)$/i, "")
    .replace(/^\//, "")
    .trim()
    .replace(/^./, (c) => c.toUpperCase()) || "Screen";

/** Every screenshot under one `##` heading becomes one viewer: a tab per screen. */
function screenViewers(root: Root) {
  const groups: number[][] = [[]];
  root.children.forEach((node, i) => (isElement(node, "h2") ? groups.push([]) : groups.at(-1)!.push(i)));
  const remove = new Set<number>();
  const insert = new Map<number, Element>();
  for (const indexes of groups) {
    const slides: { label: string; node: Element }[] = [];
    let anchor: number | null = null;
    for (const i of indexes) {
      const node = root.children[i]!;
      if (hasClass(node, "figures")) {
        const caption = textOf((node as Element).children.find((f) => isElement(f))!).trim();
        slides.push({ label: screenName(caption), node: node as Element });
      } else if (isElement(node, "details")) {
        const figures: Element[] = [];
        let table = false;
        visit(node, "element", (n) => {
          if (hasClass(n, "figures")) figures.push(n);
          if (n.tagName === "table") table = true;
        });
        if (!figures.length || table) continue;
        const label = textOf(node.children.find((c) => isElement(c, "summary")) ?? txt("")).trim();
        figures.forEach((f) => slides.push({ label, node: f }));
      } else continue;
      anchor ??= i;
      remove.add(i);
    }
    if (anchor === null) continue;
    insert.set(anchor, el("div", { className: ["viewer-block"], dataArrows: "true", dataLabels: JSON.stringify(slides.map((s) => s.label)) }, slides.map((s) => s.node)));
  }
  root.children = root.children.flatMap((node, i) => (insert.has(i) ? [insert.get(i)!] : remove.has(i) ? [] : [node]));
}

/**
 * Turns plain Markdown output into specline's blocks, as the spec design draws them. Runs after
 * sanitising, so the classes it adds survive and nothing a document author writes can add them.
 */
export function rehypeSpecline(options: SpeclineOptions = {}) {
  return (tree: Root) => {
    // Tables that become something else, before cells get labels.
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName !== "table" || !parent || index === undefined) return undefined;
      const replaced = decisionCards(node) ?? compareTable(node);
      if (!replaced) return "skip";
      parent.children.splice(index, 1, ...replaced);
      return index + replaced.length;
    });

    visit(tree, "element", (node, index, parent) => {
      if (node.tagName === "pre") {
        const code = node.children.find((c): c is Element => isElement(c, "code"));
        const lang = code ? classes(code).find((c) => c.startsWith("language-"))?.slice(9) : undefined;
        // ```mermaid → a diagram; ```stepper → a walkthrough. Both drawn by components.
        if (code && (lang === "mermaid" || lang === "stepper")) {
          parent!.children[index!] = el("div", { className: [`${lang}-block`], dataSource: textOf(code).replace(/\n$/, "") });
          return "skip";
        }
        if (lang) node.properties.dataLanguage = lang;
      }
      if (node.tagName === "img" && options.resolveImage) node.properties.src = options.resolveImage(String(node.properties.src ?? ""));
      if (node.tagName === "h2") node.properties.id = slug(textOf(node));

      // A cell that is exactly a status word becomes a label.
      if (node.tagName === "td") {
        const value = textOf(node).trim();
        if (STATUS.has(value)) node.children = [el("span", { className: ["pill"], dataS: value.toLowerCase() }, [txt(value)])];
      }

      // > [!NOTE] → a callout.
      if (node.tagName === "blockquote") {
        const first = node.children.find((c): c is Element => isElement(c));
        const lead = first?.children[0];
        const match = lead?.type === "text" ? CALLOUT.exec(lead.value) : null;
        if (lead?.type === "text" && match) {
          lead.value = lead.value.slice(match[0].length);
          node.tagName = "div";
          node.properties = { className: ["callout"], dataKind: match[1]!.toLowerCase() };
        }
      }

      // A paragraph of only images → figures with captions, side by side.
      if (node.tagName === "p") {
        const images = node.children.filter((c): c is Element => isElement(c, "img"));
        if (images.length && node.children.every((c) => isBlank(c) || isElement(c, "img"))) {
          node.tagName = "div";
          node.properties = { className: ["figures"], dataCount: images.length };
          node.children = images.map((img) => {
            const caption = String(img.properties.title ?? img.properties.alt ?? "");
            delete img.properties.title;
            img.properties.loading = "lazy";
            const link = el("a", { href: String(img.properties.src ?? ""), target: "_blank", rel: ["noreferrer"], title: "Open full size" }, [img]);
            return el("figure", {}, caption ? [link, el("figcaption", {}, [txt(caption)])] : [link]);
          });
        }
      }
      return undefined;
    });

    // Top-level lists of bold leads become cards.
    tree.children = tree.children.map((node) => (isElement(node, "ul") || isElement(node, "ol") ? (cardList(node) ?? node) : node));

    // Screens under one heading become one viewer; then remaining disclosures become titled cards.
    screenViewers(tree);
    visit(tree, "element", (node) => {
      if (node.tagName !== "details") return;
      const summary = node.children.find((c): c is Element => isElement(c, "summary"));
      node.tagName = "div";
      node.properties = { className: ["aside"] };
      node.children = [el("h4", {}, [txt(summary ? textOf(summary).replace(/\s*·.*$/, "").trim() : "")]), ...node.children.filter((c) => c !== summary)];
    });

    // Long grouped tables become tabs; other tables scroll sideways instead of squeezing.
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName !== "table" || !parent || index === undefined) return undefined;
      if (isElement(parent as Element, "div") && hasClass(parent as Element, "table-scroll")) return "skip";
      parent.children[index] = groupedTable(node) ?? el("div", { className: ["table-scroll"] }, [node]);
      return "skip";
    });
  };
}
