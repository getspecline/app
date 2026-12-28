import { useEffect, useState } from "react";

/** Copies with the Clipboard API, falling back to a hidden text area where the browser refuses it. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

/** Text to paste somewhere else (a command, an address, a prompt) with a Copy button that confirms. */
export function CopyField({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className="copy">
      <pre>{text}</pre>
      <button
        type="button"
        className="copy-button"
        data-copied={copied || undefined}
        aria-label={copied ? "Copied" : label}
        onClick={async () => setCopied(await copyText(text))}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          {copied ? <path d="M3.5 8.5l3 3 6-7" /> : <><rect x="5.5" y="5.5" width="8" height="8" rx="2" /><path d="M10.5 3.5v-.5a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" /></>}
        </svg>
        <span aria-hidden="true">{copied ? "Copied" : "Copy"}</span>
      </button>
      <span className="visually-hidden" role="status">{copied ? "Copied to the clipboard" : ""}</span>
    </div>
  );
}
