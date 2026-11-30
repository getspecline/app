import { useParams } from "@tanstack/react-router";

/** First path segments that are not workspaces: the app's own pages and old addresses. Keep in step with RESERVED_SLUGS in core. */
const OWN = new Set(["", "login", "consent", "new", "api", "mcp", "files", "assets", "specs", "settings", "agents", "_components"]);
const KEY = "specline.workspace";

/** The workspace the address bar is in, or null on pages outside any (sign-in, consent, creating one). */
export const currentWorkspace = (): string | null => {
  const first = window.location.pathname.split("/")[1] ?? "";
  return OWN.has(first) ? null : decodeURIComponent(first);
};

/** The workspace this browser was last in, to open at "/". */
export const lastWorkspace = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export const rememberWorkspace = (slug: string) => {
  try {
    localStorage.setItem(KEY, slug);
  } catch {
    // Private windows may refuse; the app then opens the first workspace instead.
  }
};

/** The `$workspace` of the page being shown, for links that stay in it. Only inside the workspace's routes. */
export const useWorkspaceSlug = () => useParams({ from: "/$workspace" }).workspace;
