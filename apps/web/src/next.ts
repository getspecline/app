/**
 * Where to go after signing in or creating a workspace, as a path on this site, or null when `next`
 * is not one. A browser drops tabs and newlines from an address and reads a backslash as a slash, so
 * "/\t/evil.example" goes to another site: any control character or backslash is refused outright,
 * and what is left must resolve to this origin.
 */
export const safeNext = (next: string | undefined, origin: string): string | null => {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return null;
  // oxlint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(next)) return null;
  let url: URL;
  try {
    url = new URL(next, origin);
  } catch {
    return null;
  }
  return url.origin === origin ? url.pathname + url.search + url.hash : null;
};
