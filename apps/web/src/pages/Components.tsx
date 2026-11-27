import { useState } from "react";
import { Markdown } from "../Markdown";
import { PageHead } from "../ui";
import source from "./components.md?raw";

interface Entry {
  id: string;
  title: string;
  when: string;
  markdown: string;
}

/** Splits components.md into entries at each `=== Title | When to use ===` line. */
const ENTRIES: Entry[] = source
  .split(/^=== /m)
  .filter(Boolean)
  .map((chunk) => {
    const [head, ...body] = chunk.split("\n");
    const [title, when] = head!.split(" | ");
    return {
      id: title!.trim().toLowerCase().replace(/\W+/g, "-"),
      title: title!.trim(),
      when: (when ?? "").trim(),
      markdown: body.join("\n").trim(),
    };
  });

function Example({ entry }: { entry: Entry }) {
  const [showSource, setShowSource] = useState(false);
  return (
    <section className="showcase-item" id={entry.id}>
      <header>
        <h2>{entry.title}</h2>
        <Markdown source={entry.when} />
        <div className="seg" role="group" aria-label="View">
          <button aria-pressed={!showSource} onClick={() => setShowSource(false)}>Preview</button>
          <button aria-pressed={showSource} onClick={() => setShowSource(true)}>Markdown</button>
        </div>
      </header>
      {showSource ? <pre className="showcase-source">{entry.markdown}</pre> : <div className="showcase-preview"><Markdown source={entry.markdown} /></div>}
    </section>
  );
}

/** Every element a spec can contain, drawn by the same renderer specs use, with the Markdown that makes it. */
export function Components() {
  return (
    <>
      <PageHead title="Components" note="Everything a spec can contain. Each example is drawn exactly as it appears in a spec; switch to Markdown to see what to write." />
      <div className="wrap showcase">
        <nav className="showcase-index" aria-label="Components">
          {ENTRIES.map((e) => (
            <a key={e.id} href={`#${e.id}`}>{e.title}</a>
          ))}
        </nav>
        <div className="showcase-list">
          {ENTRIES.map((e) => (
            <Example key={e.id} entry={e} />
          ))}
        </div>
      </div>
    </>
  );
}
