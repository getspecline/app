import { useEffect, useId, useRef, useState } from "react";
import { loadMermaid } from "./mermaid";

/** Any other diagram type, drawn by Mermaid itself at its natural size. */
export function MermaidDiagram({ source }: { source: string }) {
  const id = `m${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ drawn?: boolean; error?: string }>({});
  useEffect(() => {
    let cancelled = false;
    loadMermaid()
      .then((mermaid) => mermaid.render(id, source))
      .then(({ svg }) => {
        if (cancelled || !box.current) return;
        box.current.innerHTML = svg;
        setState({ drawn: true });
      })
      .catch((e: unknown) => !cancelled && setState({ error: e instanceof Error ? e.message : String(e) }));
    return () => {
      cancelled = true;
    };
  }, [id, source]);
  return (
    <div className={state.error ? "dg dg-error" : "dg dg-mermaid"} role="img" aria-label="Diagram">
      {state.error ? (
        <>
          <p>This diagram has an error: {state.error.split("\n")[0]}</p>
          <pre>{source}</pre>
        </>
      ) : state.drawn ? null : <div className="dg-loading">Drawing diagram…</div>}
      <div ref={box} />
    </div>
  );
}
