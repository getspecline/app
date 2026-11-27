import { useQuery } from "@tanstack/react-query";
import { Link, Outlet } from "@tanstack/react-router";
import { useEffect } from "react";
import { ApiError, call } from "../api";
import { authClient } from "../auth";
import { Loading, Problem } from "../ui";

export const Logo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect className="tile" width="24" height="24" rx="6.5" />
    <path d="M8 8v4.5a3.5 3.5 0 0 0 3.5 3.5H15" />
    <circle cx="8" cy="7.5" r="2.25" />
    <circle cx="16" cy="16" r="2.25" />
  </svg>
);

export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => call((api) => api.documents.me()), retry: false });

/** The top bar around every signed-in page. Signed-out visitors go to the sign-in page. */
export function Layout() {
  const me = useMe();
  const signedOut = me.error instanceof ApiError && me.error.tag === "Unauthorized";
  // One hard redirect, taken from the address the visitor actually opened. A router redirect here
  // re-ran while the navigation was pending and wrapped its own URL into `next` again and again.
  useEffect(() => {
    if (signedOut) window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }, [signedOut]);
  if (me.isLoading || signedOut) return <Loading />;
  if (me.error) return <Problem error={me.error} />;

  return (
    <>
      <header className="top">
        <div className="wrap top-inner">
          <Link className="brand" to="/"><Logo /> specline</Link>
          <nav aria-label="Main">
            <Link to="/" activeOptions={{ exact: true }} activeProps={{ "aria-current": "page" }}>Dashboard</Link>
            <Link to="/specs" activeProps={{ "aria-current": "page" }}>Specs</Link>
            <Link to="/agents" activeProps={{ "aria-current": "page" }}>Agents</Link>
            <Link to="/components" activeProps={{ "aria-current": "page" }}>Components</Link>
          </nav>
          <div className="tools">
            <span className="kind">{me.data?.name}</span>
            <button
              className="btn"
              onClick={async () => {
                await authClient.signOut();
                window.location.href = "/login";
              }}
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      <Outlet />
    </>
  );
}
