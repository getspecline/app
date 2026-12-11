import type { ReactNode } from "react";
import { Mark } from "./primitives";

/** The pastel picture beside sign-in: a spec card an agent wrote, waiting for a person's approval. */
function SpecArt() {
  return (
    <svg className="auth-art" viewBox="0 0 420 300" aria-hidden="true">
      <rect x="24" y="74" width="270" height="190" rx="22" fill="var(--lilac)" transform="rotate(-6 159 169)" />
      <rect x="66" y="40" width="320" height="214" rx="22" fill="var(--card)" stroke="var(--ink)" strokeWidth="2" />
      <rect x="94" y="70" width="150" height="16" rx="8" fill="var(--ink)" />
      <rect x="94" y="98" width="230" height="9" rx="4.5" fill="var(--line)" />
      <rect x="94" y="116" width="190" height="9" rx="4.5" fill="var(--line)" />
      <rect x="94" y="146" width="120" height="30" rx="15" fill="var(--mint)" />
      <rect x="108" y="157" width="80" height="8" rx="4" fill="var(--mint-ink)" opacity=".55" />
      <rect x="222" y="146" width="96" height="30" rx="15" fill="var(--butter)" />
      <rect x="236" y="157" width="58" height="8" rx="4" fill="var(--butter-ink)" opacity=".55" />
      <rect x="94" y="200" width="104" height="34" rx="17" fill="var(--ink)" />
      <rect x="114" y="213" width="64" height="8" rx="4" fill="var(--paper)" />
      <rect x="206" y="200" width="112" height="34" rx="17" fill="none" stroke="var(--ink)" strokeWidth="2" />
      <g transform="translate(330 6)">
        <circle cx="30" cy="30" r="26" fill="var(--mint)" stroke="var(--ink)" strokeWidth="2" />
        <path d="M18 31l8 8 16-17" fill="none" stroke="var(--mint-ink)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <path className="auth-spark" d="M36 30 l5 -12 l5 12 l12 5 l-12 5 l-5 12 l-5 -12 l-12 -5z" fill="var(--peach)" />
    </svg>
  );
}

/**
 * Sign-in: the brand on one side with a big line and a picture, the task on the other. On a phone the
 * brand side shrinks to the mark and the line. Without a headline (consent), the task takes the whole
 * page under the mark.
 */
export function AuthLayout({ headline, children }: { headline?: ReactNode; children: ReactNode }) {
  if (headline === undefined) {
    return (
      <div className="auth auth-full">
        <div className="mark"><Mark /></div>
        <main className="auth-main">
          <div className="auth-panel">{children}</div>
        </main>
      </div>
    );
  }
  return (
    <div className="auth">
      <aside className="auth-brand">
        <div className="mark"><Mark /></div>
        <p className="auth-headline">{headline}</p>
        <SpecArt />
      </aside>
      <main className="auth-main">
        <div className="auth-panel">{children}</div>
      </main>
    </div>
  );
}
