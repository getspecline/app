import { useEffect, useState } from "react";

/** Copies with the Clipboard API, falling back to a hidden text area where the browser refuses it. */
async function copyText(text: string): Promise<boolean> {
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
export function CopyField({ text, label = "Copy", multiline }: { text: string; label?: string; multiline?: boolean }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className="copy" data-multiline={multiline || undefined}>
      <pre>{text}</pre>
      <button
        type="button"
        className="copy-button"
        data-copied={copied || undefined}
        aria-label={copied ? "Copied" : label}
        onClick={async () => setCopied(await copyText(text))}
      >
        <span aria-hidden="true">{copied ? "Copied" : "Copy"}</span>
      </button>
      <span className="visually-hidden" role="status">{copied ? "Copied to the clipboard" : ""}</span>
    </div>
  );
}
