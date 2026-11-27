import { Children, createContext, isValidElement, useContext, useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { Diagram } from "./diagrams/Diagram";
import { rehypeSpecline, type SpeclineOptions } from "./rehype-specline";
import { Stepper } from "./Stepper";
import { Viewer } from "./Viewer";

/** GitHub's rules, which already allow <details>/<summary>, plus relative image links to uploaded files. */
const schema = { ...defaultSchema, protocols: { ...defaultSchema.protocols, src: ["http", "https"] } };

const ICON = {
  note: (
    <svg viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="12" fill="#fff" /><path d="M13 11.5v7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /><circle cx="13" cy="7.8" r="1.6" fill="currentColor" /></svg>
  ),
  warn: (
    <svg viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="12" fill="#fff" /><path d="M13 7v7.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /><circle cx="13" cy="18.6" r="1.6" fill="currentColor" /></svg>
  ),
};

const Options = createContext<SpeclineOptions>({});

const components: Components = {
  div: ({ node, children, ...props }) => {
    const className = String(node?.properties.className ?? "");
    const source = String(node?.properties.dataSource ?? "");
    if (className.includes("mermaid-block")) return <Diagram source={source} />;
    if (className.includes("stepper-block")) return <Stepper source={source} />;
    if (className.includes("viewer-block")) {
      const labels = JSON.parse(String(node?.properties.dataLabels ?? "[]")) as string[];
      return <Viewer labels={labels} arrows={node?.properties.dataArrows === "true"}>{Children.toArray(children).filter(isValidElement)}</Viewer>;
    }
    if (className.includes("callout")) {
      const kind = String(node?.properties.dataKind ?? "note");
      return <div {...props}>{kind === "note" || kind === "tip" ? ICON.note : ICON.warn}<div>{children}</div></div>;
    }
    return <div {...props}>{children}</div>;
  },
  a: ({ node: _node, href, ...props }) => {
    const external = href && /^https?:\/\//.test(href);
    return <a href={href} {...props} {...(external ? { target: "_blank", rel: "noreferrer" } : {})} />;
  },
};

/**
 * A spec's Markdown with specline's elements: diagrams, cards, before-and-after rows, decision cards,
 * screen viewers, callouts, status labels and scrolling tables. Raw HTML is allowed but cleaned.
 */
export function Markdown({ source, resolveImage }: { source: string; resolveImage?: SpeclineOptions["resolveImage"] }) {
  const inherited = useContext(Options);
  const options = useMemo(() => (resolveImage ? { resolveImage } : inherited), [resolveImage, inherited]);
  return (
    <Options.Provider value={options}>
      <div className="md">
        <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw, [rehypeSanitize, schema], [rehypeSpecline, options]]} components={components}>
          {source}
        </ReactMarkdown>
      </div>
    </Options.Provider>
  );
}


