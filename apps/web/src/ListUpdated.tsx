import { ago } from "@specline/ui";

export function ListUpdated({ at }: { at: string }) {
  const exact = new Date(at).toLocaleString();
  return <time className="list-updated" dateTime={at} title={exact} aria-label={"Updated " + exact}>{ago(at)}</time>;
}
