/**
 * First path segments the web app and the Worker use themselves: its pages, its API and old
 * addresses. None of them is a workspace's address. Core reserves them; the web reads them to tell
 * a workspace page from its own.
 */
export const APP_PATHS = ["api", "mcp", "files", "assets", "login", "consent", "new", "specs", "settings", "agents", "_components"] as const;
