import { useId } from "react";
import { DiagramCanvas } from "./DiagramCanvas";
import { loadMermaid } from "./mermaid";
import { Frame, Legend, useDiagram } from "./shared";

/** Other Mermaid types use the SVG's own coordinate system as the canvas size. */
export function MermaidDiagram({ source }: { source: string }) {
  const id = `m${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const { ref, data, error } = useDiagram(source, async () => {
    const mermaid = await loadMermaid();
    const { svg } = await mermaid.render(id, source);
    const template = document.createElement("template");
    template.innerHTML = svg;
    const root = template.content.querySelector("svg");
    if (!root) throw new Error("Missing diagram SVG");
    const { width, height } = root.viewBox.baseVal;
    if (width && height) {
      root.style.width = width + "px";
      root.style.height = height + "px";
      root.style.maxWidth = "none";
    }
    return template.innerHTML;
  });
  if (!data) return <Frame frameRef={ref} error={error} source={source} label="Diagram" />;
  return (
    <DiagramCanvas label="Diagram" legend={<Legend used={[]} hint="Drag to pan" />}>
      <div className="dg-mermaid" dangerouslySetInnerHTML={{ __html: data }} />
    </DiagramCanvas>
  );
}
