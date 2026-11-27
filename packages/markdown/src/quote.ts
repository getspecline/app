import type { Nodes } from "mdast";
import remarkParse from "remark-parse";
import { unified } from "unified";

/** How much text around a quote is kept so a reader can find the same spot again. */
export const QUOTE_CONTEXT = 32;

export interface Quote {
  text: string;
  prefix: string;
  suffix: string;
}

/**
 * The words a section shows once rendered, without Markdown syntax, link targets or HTML tags.
 * Blocks are separated by a space. Tables are not parsed (no GFM), so their pipes are dropped here.
 */
export function plainText(markdown: string): string {
  const out: string[] = [];
  const walk = (node: Nodes) => {
    switch (node.type) {
      case "text":
      case "inlineCode":
        out.push(node.value);
        return;
      case "code":
        out.push(" ", node.value, " ");
        return;
      case "html":
        out.push(" ", node.value.replace(/<[^>]*>/g, " "), " ");
        return;
      case "image":
        out.push(node.alt ?? "");
        return;
      case "break":
        out.push(" ");
        return;
    }
    if ("children" in node) {
      for (const child of node.children) walk(child as Nodes);
      // Inline containers (emphasis, links) join their neighbours; blocks are separated.
      if (!["emphasis", "strong", "delete", "link", "linkReference"].includes(node.type)) out.push(" ");
    }
  };
  walk(unified().use(remarkParse).parse(markdown));
  return normalize(out.join("").replace(/\|/g, " "));
}

/** Compares text the way a reader sees it: one space for any run of whitespace. */
const normalize = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim();

/** Where the quote is in the section's rendered text, or failing that in its Markdown source. */
export function findQuote(markdown: string, quote: string): Quote | null {
  const text = normalize(quote);
  if (!text) return null;
  for (const haystack of [plainText(markdown), normalize(markdown)]) {
    const at = haystack.indexOf(text);
    if (at >= 0) {
      return {
        text,
        prefix: haystack.slice(Math.max(0, at - QUOTE_CONTEXT), at),
        suffix: haystack.slice(at + text.length, at + text.length + QUOTE_CONTEXT),
      };
    }
  }
  return null;
}

/** Whether a section still contains the quoted text. */
export const quoteOccurs = (markdown: string, quote: string) => findQuote(markdown, quote) !== null;
