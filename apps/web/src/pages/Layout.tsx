import { Loading, Mark, PageHead, Problem, TopBar } from "@specline/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ApiError, call } from "../api";
import { authClient } from "../auth";
import { FeedbackDialog } from "../feedback";
import { NotificationsBell } from "../notifications";
import { coverWithSplash } from "../splash";
import { lastWorkspace, rememberWorkspace, useWorkspaceSlug } from "../workspace";

/** The signed-in account and the workspaces it is in. */
export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => call((api) => api.documents.me()), retry: false });

/** The signed-in person in the workspace of the address: their member id, name and role. Undefined until loaded, or when not a member. */
export const useMembership = () => {
  const me = useMe();
  const slug = useWorkspaceSlug();
  return me.data?.workspaces.find((m) => m.workspace.slug === slug);
};

/** True while `me` says nobody is signed in, after sending the visitor to sign in. */
export const useSignInRedirect = (me: ReturnType<typeof useMe>) => {
  const signedOut = me.error instanceof ApiError && me.error.tag === "Unauthorized";
  // One hard redirect, taken from the address the visitor actually opened. A router redirect here
  // re-ran while the navigation was pending and wrapped its own URL into `next` again and again.
  useEffect(() => {
    if (signedOut) window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }, [signedOut]);
  return signedOut;
};

/**
 * "/" and addresses from before workspaces: the same path in the last workspace this browser was in,
 * when the account is still in it, else in its first one. Without any workspace, creating one.
 */
export function OpenWorkspace() {
  const me = useMe();
  const signedOut = useSignInRedirect(me);
  const { history } = useRouter();
  const workspaces = me.data?.workspaces;
  useEffect(() => {
    if (!workspaces) return;
    const last = lastWorkspace();
    const slug = (workspaces.find((m) => m.workspace.slug === last) ?? workspaces[0])?.workspace.slug;
    const { pathname, search, hash } = window.location;
    history.replace(slug ? `/${encodeURIComponent(slug)}${pathname === "/" ? "" : pathname}${search}${hash}` : "/new");
  }, [workspaces, history]);
  return me.error && !signedOut ? <Problem error={me.error} /> : <Loading />;
}

/** Signs out under the splash, grown from `from`; the sign-in page lifts it once it is ready. */
const signOut = async (from?: Element) => {
  await Promise.all([authClient.signOut(), coverWithSplash(from)]);
  window.location.href = "/login";
};

interface WorkspaceRef {
  id: string;
  name: string;
  slug: string;
}

/** The workspace this page is in, opening in place to the other ones and to creating one. */
function WorkspaceSwitch({ current, others }: { current: WorkspaceRef; others: WorkspaceRef[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" role="menuitem" className="menu-workspace" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>
          <small>Workspace</small>
          <b>{current.name}</b>
        </span>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
      </button>
      {open ? (
        <div className="menu-sub" role="group" aria-label="Switch workspace">
          {/* Plain links, so switching loads the page afresh and no cached data crosses workspaces. */}
          {others.map((w) => <a key={w.id} role="menuitem" href={`/${encodeURIComponent(w.slug)}`}>{w.name}</a>)}
          <a role="menuitem" href="/new" className="menu-add">Create workspace</a>
        </div>
      ) : null}
    </>
  );
}

/**
 * Until the account confirms its email: one quiet line, with a way to send the link again. The
 * demo account is verified by the server, so it never sees this.
 */
export function VerifyEmailNote() {
  const me = useMe();
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  if (!me.data || me.data.emailVerified) return null;
  const { email } = me.data;
  const resend = async () => {
    setState("sending");
    const result = await authClient.sendVerificationEmail({ email, callbackURL: "/" });
    setState(result.error ? "failed" : "sent");
  };
  return (
    <p className="auth-note small verify-note">
      Confirm your email: we sent a link to {email}. It lets you join workspaces you're invited to.{" "}
      {state === "sent" ? "Sent." : state === "failed" ? "Could not send it, try again later." : (
        <button type="button" className="link-button" disabled={state === "sending"} onClick={() => void resend()}>Resend</button>
      )}
    </p>
  );
}

/** The top bar around every page of a workspace. Signed-out visitors go to the sign-in page. */
export function Layout() {
  const me = useMe();
  const signedOut = useSignInRedirect(me);
  const workspace = useWorkspaceSlug();
  const membership = useMembership();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [feedback, setFeedback] = useState(false);
  useEffect(() => {
    if (membership) rememberWorkspace(membership.workspace.slug);
  }, [membership]);
  if (me.isLoading || signedOut) return <Loading />;
  // A failed background refetch (window focus, a network blip) keeps the data it had: keep showing it.
  if (!me.data) return <Problem error={me.error} />;
  if (!membership) {
    return (
      <>
        <PageHead title="You are not in a workspace at this address" note={<>It does not exist, or you have not been added to it. <a href="/">Open your workspaces</a></>} />
        <div className="wrap">
          <button type="button" className="btn" onClick={(e) => void signOut(e.currentTarget)}>Sign out</button>
        </div>
      </>
    );
  }

  return (
    <>
      <TopBar
        home={<Link className="mark" to="/$workspace" params={{ workspace }}><Mark /></Link>}
        nav={
          <>
            <Link to="/$workspace" params={{ workspace }} activeOptions={{ exact: true }} activeProps={{ "aria-current": "page" }}>dashboard</Link>
            <Link to="/$workspace/specs" params={{ workspace }} activeProps={{ "aria-current": "page" }}>documents</Link>
            <Link to="/$workspace/knowledge" params={{ workspace }} activeProps={{ "aria-current": "page" }}>knowledge</Link>
            <Link to="/$workspace/settings" params={{ workspace }} activeProps={{ "aria-current": "page" }}>settings</Link>
          </>
        }
        person={{ id: membership.memberId, name: membership.name }}
        inbox={<NotificationsBell />}
        menu={
          <>
            <WorkspaceSwitch current={membership.workspace} others={me.data.workspaces.filter((m) => m.workspace.id !== membership.workspace.id).map((m) => m.workspace)} />
            <hr className="menu-rule" />
            <Link role="menuitem" to="/$workspace/agents" params={{ workspace }}>Your agents</Link>
            <Link role="menuitem" to="/$workspace/help" params={{ workspace }}>Help</Link>
            <button type="button" role="menuitem" onClick={() => setFeedback(true)}>Send feedback</button>
            <button type="button" role="menuitem" onClick={(e) => void signOut(e.currentTarget)}>Sign out</button>
          </>
        }
      />
      <FeedbackDialog open={feedback} onClose={() => setFeedback(false)} />
      <div className="wrap"><VerifyEmailNote /></div>
      {/* Keep the reader navigation mounted while the selected article changes. */}
      <div className="page" key={pathname.startsWith(`/${workspace}/knowledge/`) ? `reader:${workspace}` : pathname}>
        <Outlet />
      </div>
    </>
  );
}
