import type { ReactNode } from "react";

/** Where someone is in a short sequence: numbered dots joined by a line that fills as they go. */
export function Steps({ steps, current, label }: { steps: ReadonlyArray<string>; current: number; label: string }) {
  return (
    <ol className="progress-steps" aria-label={label} style={{ "--progress": steps.length > 1 ? current / (steps.length - 1) : 1 } as React.CSSProperties}>
      {steps.map((step, i) => (
        <li key={step} data-state={i < current ? "done" : i === current ? "current" : "next"} aria-current={i === current ? "step" : undefined}>
          <span className="dot" aria-hidden="true">{i < current ? <svg viewBox="0 0 16 16"><path d="M4 8.5l2.5 2.5L12 5.5" /></svg> : i + 1}</span>
          <span className="label">{step}</span>
        </li>
      ))}
    </ol>
  );
}

const CONFETTI = ["mint", "butter", "lilac", "sky", "peach"] as const;

/** A short burst of pastel confetti around its children. Still under prefers-reduced-motion. */
export function Celebrate({ children }: { children: ReactNode }) {
  return (
    <div className="celebrate">
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: 18 }, (_, i) => (
          <i key={i} data-tone={CONFETTI[i % CONFETTI.length]} style={{ "--a": `${(i * 360) / 18}deg`, "--d": `${70 + ((i * 37) % 60)}px`, "--r": `${(i * 53) % 360}deg` } as React.CSSProperties} />
        ))}
      </div>
      {children}
    </div>
  );
}
