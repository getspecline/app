import ReactMarkdown, { type Components } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { templateFor } from "@specline/contract";
import { ErDiagram } from "./diagrams/ErDiagram";
import { FlowDiagram } from "./diagrams/FlowDiagram";
import { SequenceDiagram } from "./diagrams/SequenceDiagram";
import { StepsDiagram } from "./diagrams/StepsDiagram";
import { Stepper } from "./Stepper";
import { kindOf, Mermaid } from "./Mermaid";
import { rehypeSpecline } from "./rehype-specline";

/** GitHub's rules, which already allow <details>/<summary>, plus relative image links to uploaded files. */
const schema = { ...defaultSchema, protocols: { ...defaultSchema.protocols, src: ["http", "https"] } };

const components: Components = {
  div: ({ node, ...props }) => {
    const className = String(node?.properties.className ?? "");
    if (className.includes("stepper-block")) return <Stepper source={String(node!.properties.dataSource ?? "")} />;
    if (!className.includes("mermaid-block")) return <div {...props} />;
    const source = String(node!.properties.dataSource ?? "");
    const kind = kindOf(source);
    // specline draws the common diagram types itself; anything else is drawn by Mermaid.
    if (kind === "flowchart" || kind === "graph") return templateFor(source) === "steps" ? <StepsDiagram source={source} /> : <FlowDiagram source={source} />;
    if (kind === "sequenceDiagram") return <SequenceDiagram source={source} />;
    if (kind === "erDiagram") return <ErDiagram source={source} />;
    return <Mermaid source={source} />;
  },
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
