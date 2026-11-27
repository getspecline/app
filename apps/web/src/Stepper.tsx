import { useMemo, useState } from "react";
import { Markdown } from "./Markdown";
import { parseSteps } from "./parse-steps";

/**
 * A walkthrough: one step at a time, moved by the reader with the numbered steps, Previous / Next, or
 * the arrow keys. Each step's content is ordinary spec Markdown, so it can hold screenshots or diagrams.
 */
export function Stepper({ source }: { source: string }) {
  const steps = useMemo(() => parseSteps(source), [source]);
  const [index, setIndex] = useState(0);
  if (!steps.length) return <pre>{source}</pre>;
  const step = steps[Math.min(index, steps.length - 1)]!;
  const go = (next: number) => setIndex(Math.max(0, Math.min(steps.length - 1, next)));

  return (
    <div
      className="stepper"
      tabIndex={0}
      aria-roledescription="walkthrough"
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(index + 1);
        if (e.key === "ArrowLeft") go(index - 1);
      }}
    >
      <ol className="stepper-track">
        {steps.map((s, i) => (
          <li key={i} data-state={i < index ? "done" : i === index ? "current" : "next"}>
            <button onClick={() => go(i)} aria-current={i === index ? "step" : undefined}>
              <span className="stepper-num">{i + 1}</span>
              <span className="stepper-title">{s.title}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="stepper-body">
        <h3>
          <span className="stepper-of">
            Step {index + 1} of {steps.length}
          </span>
          {step.title}
        </h3>
        <Markdown source={step.markdown} />
      </div>
      <div className="stepper-nav">
        <button className="btn" onClick={() => go(index - 1)} disabled={index === 0}>
          ← Previous
        </button>
        <button className="btn primary" onClick={() => go(index + 1)} disabled={index === steps.length - 1}>
          Next →
        </button>
      </div>
    </div>
  );
}
