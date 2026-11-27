import { type ReactElement, useState } from "react";
import { Tabs } from "../app/Tabs";

/** One panel at a time under a row of tabs: groups of a long table, or screens, which also get arrows to step through. */
export function Viewer({ labels, arrows = false, children }: { labels: string[]; arrows?: boolean; children: ReactElement[] }) {
  const [at, setAt] = useState(0);
  const count = children.length;
  const go = (i: number) => setAt(Math.max(0, Math.min(count - 1, i)));
  return (
    <div className="viewer">
      <div className="viewer-bar">
        <Tabs variant="soft" label="Views" items={labels.map((label, i) => ({ key: String(i), label }))} selected={String(at)} onSelect={(k) => go(Number(k))} />
        {arrows && count > 1 ? (
          <div className="viewer-nav">
            <span data-comment-skip="true">{at + 1} / {count}</span>
            <button type="button" aria-label="Previous" disabled={at === 0} onClick={() => go(at - 1)}>←</button>
            <button type="button" aria-label="Next" disabled={at === count - 1} onClick={() => go(at + 1)}>→</button>
          </div>
        ) : null}
      </div>
      <div role="tabpanel">{children[at]}</div>
    </div>
  );
}
