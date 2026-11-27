import { Loading, Mark, Problem, TopBar } from "@specline/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, Outlet } from "@tanstack/react-router";
import { useEffect } from "react";
import { ApiError, call } from "../api";
import { authClient } from "../auth";
import { NotificationsBell } from "../notifications";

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
      <TopBar
        home={<Link className="mark" to="/"><Mark /></Link>}
        nav={
          <>
            <Link to="/" activeOptions={{ exact: true }} activeProps={{ "aria-current": "page" }}>dashboard</Link>
            <Link to="/specs" activeProps={{ "aria-current": "page" }}>documents</Link>
            <Link to="/settings" activeProps={{ "aria-current": "page" }}>settings</Link>
          </>
        }
        person={{ id: me.data!.id, name: me.data!.name }}
        inbox={<NotificationsBell />}
        menu={
          <>
            <button
              type="button"
              role="menuitem"
              onClick={async () => {
                await authClient.signOut();
                window.location.href = "/login";
              }}
            >
              Sign out
            </button>
          </>
        }
      />
      <Outlet />
    </>
  );
}
