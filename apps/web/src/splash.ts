import { useIsFetching } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";

/**
 * The splash between signing in and the workspace, and on signing out. It grows the brand over the page from
 * the button that was pressed; the page reloads under it, and index.html shows it again from the
 * first paint; once the next page has loaded, the mark zooms away and the page settles in.
 * The markup and styles live in index.html.
 */
const KEY = "specline:splash";
const root = document.documentElement;
/** Long enough to read as a moment, short enough to never feel like waiting. */
const SHORTEST = 450;
const LONGEST = 4000;
const shownAt = performance.now();

/** Covers the page, growing from `from`, and keeps the cover over the next page load. */
export async function coverWithSplash(from?: Element | null) {
  const box = from?.getBoundingClientRect();
  if (box) {
    root.style.setProperty("--x", `${box.left + box.width / 2}px`);
    root.style.setProperty("--y", `${box.top + box.height / 2}px`);
  }
  sessionStorage.setItem(KEY, "1");
  root.dataset.splash = "enter";
  await new Promise((done) => setTimeout(done, 650));
}

function lift() {
  sessionStorage.removeItem(KEY);
  if (root.dataset.splash !== "hold") return;
  root.dataset.splash = "leave";
  setTimeout(() => delete root.dataset.splash, 800);
}

/** Lifts the splash once the page under it has nothing left to load, or after a few seconds regardless. */
export function useLiftSplash() {
  const fetching = useIsFetching();
  const settled = useRouterState({ select: (s) => s.status === "idle" && s.location.pathname !== "/" });
  const ready = fetching === 0 && settled;
  useEffect(() => {
    if (root.dataset.splash !== "hold") return;
    const late = setTimeout(lift, Math.max(0, LONGEST - (performance.now() - shownAt)));
    // Waits a beat: the page that just rendered may start loading its own data next.
    const soon = ready ? setTimeout(lift, Math.max(150, SHORTEST - (performance.now() - shownAt))) : undefined;
    return () => {
      clearTimeout(late);
      clearTimeout(soon);
    };
  }, [ready]);
}
