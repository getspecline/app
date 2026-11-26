import ReactMarkdown, { type Components } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { Mermaid } from "./Mermaid";
import { rehypeSpecline } from "./rehype-specline";

/** GitHub's rules, which already allow <details>/<summary>, plus relative image links to uploaded files. */
const schema = { ...defaultSchema, protocols: { ...defaultSchema.protocols, src: ["http", "https"] } };

const components: Components = {
  div: ({ node, ...props }) =>
    node?.properties.className && String(node.properties.className).includes("mermaid-block") ? (
      <Mermaid source={String(node.properties.dataSource ?? "")} />
    ) : (
      <div {...props} />
    ),
  a: ({ node: _node, href, ...props }) => {
    const external = href && /^https?:\/\//.test(href);
    return <a href={href} {...props} {...(external ? { target: "_blank", rel: "noreferrer" } : {})} />;
  },
};

/**
 * A section's Markdown with specline's rich blocks: diagrams, figures, callouts, status labels and
 * scrolling tables. Raw HTML is allowed but cleaned: no scripts, styles or event handlers.
 */
export function Markdown({ source }: { source: string }) {
  return (
    <div className="prose">
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw, [rehypeSanitize, schema], rehypeSpecline]} components={components}>
        {source}
      </ReactMarkdown>
    </div>
  );
}
