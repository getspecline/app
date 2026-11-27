import { SPEC_ELEMENTS, type SpecElement } from "@specline/contract";
import { useState } from "react";
import { Markdown } from "../spec/Markdown";
import desktop from "./desktop.svg?no-inline";
import dialog from "./dialog.svg?no-inline";
import mobile from "./mobile.svg?no-inline";

const SAMPLES: Record<string, string> = { "/files/example-desktop": desktop, "/files/example-mobile": mobile, "/files/example-dialog": dialog };
const sample = (src: string) => SAMPLES[src] ?? src;

function Example({ element }: { element: SpecElement }) {
  const [source, setSource] = useState(false);
  return (
    <section className="showcase-item" id={element.id}>
      <header>
        <h2>{element.name}</h2>
        <p>{element.when.replace(/`([^`]+)`/g, "$1")}</p>
        <div className="seg" role="group" aria-label={`Show ${element.name} as`}>
          <button type="button" aria-pressed={!source} onClick={() => setSource(false)}>Preview</button>
          <button type="button" aria-pressed={source} onClick={() => setSource(true)}>Markdown</button>
        </div>
      </header>
      {source ? <pre className="showcase-source">{element.markdown}</pre> : <Markdown source={element.markdown} resolveImage={sample} />}
    </section>
  );
}

/**
 * Every element a spec can contain, drawn by the renderer specs use, with the Markdown that makes it.
 * The list is the one the agent guide describes.
 */
export function Showcase() {
  return (
    <div className="wrap showcase">
      <nav className="showcase-index" aria-label="Elements">
        {SPEC_ELEMENTS.map((e) => (
          <a key={e.id} href={`#${e.id}`}>{e.name}</a>
        ))}
      </nav>
      <div>
        {SPEC_ELEMENTS.map((e) => (
          <Example key={e.id} element={e} />
        ))}
      </div>
    </div>
  );
}
