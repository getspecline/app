import { declaredTemplate } from "@specline/contract";
import { DataDiagram } from "./DataDiagram";
import { kindOf } from "./mermaid";
import { MermaidDiagram } from "./MermaidDiagram";
import { SequenceDiagram } from "./SequenceDiagram";
import { StateDiagram } from "./StateDiagram";
import { StepsDiagram } from "./StepsDiagram";
import { SystemDiagram } from "./SystemDiagram";

/** A ```mermaid block. specline draws flowcharts, sequences, state diagrams and data models itself; Mermaid draws the rest. */
export function Diagram({ source }: { source: string }) {
  const kind = kindOf(source);
  if (kind === "flowchart" || kind === "graph") return declaredTemplate(source) === "steps" ? <StepsDiagram source={source} /> : <SystemDiagram source={source} />;
  if (kind === "sequenceDiagram") return <SequenceDiagram source={source} />;
  if (kind === "erDiagram") return <DataDiagram source={source} />;
  if (kind === "stateDiagram-v2" || kind === "stateDiagram") return <StateDiagram source={source} />;
  return <MermaidDiagram source={source} />;
}
