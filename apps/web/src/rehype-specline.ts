import type { Element, ElementContent, Root, Text } from "hast";
import { visit } from "unist-util-visit";

/** Cell values shown as coloured labels. */
export const STATUS_WORDS = ["Open", "Decided", "Proposed", "New", "Changed", "Removed", "Separate", "Unchanged"];
const CALLOUT = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/;

const text = (node: ElementContent): string =>
  node.type === "text" ? node.value : node.type === "element" ? node.children.map(text).join("") : "";
const isBlank = (node: ElementContent) => (node.type === "text" && !node.value.trim()) || (node.type === "element" && node.tagName === "br");
const el = (tagName: string, properties: Element["properties"], children: ElementContent[]): Element => ({ type: "element", tagName, properties, children });

/**
 * Turns plain Markdown output into specline's richer blocks. Runs after sanitising, so the classes
 * it adds survive and nothing a document author writes can add them.
 */
export function rehypeSpecline() {
  return (tree: Root) => {
    visit(tree, "element", (node, index, parent) => {
      // ```mermaid → a block the Markdown component draws as a diagram.
      if (node.tagName === "pre") {
        const code = node.children.find((c): c is Element => c.type === "element" && c.tagName === "code");
        const classes = (code?.properties.className as string[] | undefined) ?? [];
        if (code && classes.includes("language-mermaid")) {
          parent!.children[index!] = el("div", { className: ["mermaid-block"], dataSource: text(code) }, []);
          return "skip";
        }
        // ```stepper → a walkthrough the Markdown component draws step by step.
        if (code && classes.includes("language-stepper")) {
          parent!.children[index!] = el("div", { className: ["stepper-block"], dataSource: text(code) }, []);
          return "skip";
        }
        if (code) {
          const language = classes.find((c) => c.startsWith("language-"))?.slice(9);
          if (language) node.properties.dataLanguage = language;
        }
      }

      // A cell that is exactly a status word becomes a label.
      if (node.tagName === "td" || node.tagName === "th") {
        const value = node.children.map(text).join("").trim();
        if (STATUS_WORDS.includes(value)) node.children = [el("span", { className: ["pill"], dataStatus: value.toLowerCase() }, [{ type: "text", value }])];
      }

      // > [!NOTE] → a callout.
      if (node.tagName === "blockquote") {
        const first = node.children.find((c): c is Element => c.type === "element");
        const lead = first?.children[0] as Text | undefined;
        const match = lead?.type === "text" ? CALLOUT.exec(lead.value) : null;
        if (first && lead && match) {
          lead.value = lead.value.slice(match[0].length);
          node.tagName = "div";
          node.properties = { className: ["callout"], dataKind: match[1]!.toLowerCase() };
        }
      }

      // A paragraph of only images → figures with captions, side by side.
      if (node.tagName === "p") {
        const images = node.children.filter((c): c is Element => c.type === "element" && c.tagName === "img");
        if (images.length && node.children.every((c) => isBlank(c) || (c.type === "element" && c.tagName === "img"))) {
          node.tagName = "div";
          node.properties = { className: ["figures"], dataCount: images.length };
          node.children = images.map((img) => {
            const caption = String(img.properties.title ?? "");
            delete img.properties.title;
            img.properties.loading = "lazy";
            const link = el("a", { href: String(img.properties.src ?? ""), target: "_blank", rel: ["noreferrer"], title: "Open full size" }, [img]);
            return el("figure", {}, caption ? [link, el("figcaption", {}, [{ type: "text", value: caption }])] : [link]);
          });
        }
      }
      return undefined;
    });

    // Tables scroll sideways instead of squeezing their columns. A second pass, so cells are done first.
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName !== "table" || !parent || index === undefined) return undefined;
      parent.children[index] = el("div", { className: ["table-scroll"] }, [node]);
      return "skip";
    });
  };
}
