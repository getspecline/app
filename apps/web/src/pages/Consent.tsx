import { AuthLayout, Avatar, Loading, Problem } from "@specline/ui";
import { useQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ClientLogo } from "../AgentLogo";
import { ApiError, call } from "../api";
import { authClient } from "../auth";
import { useMe } from "./Layout";

const icon = (d: string) => <svg viewBox="0 0 20 20" aria-hidden="true"><path d={d} /></svg>;
const DocIcon = () => icon("M6 2.75h5.5L15.25 6.5v10a.75.75 0 0 1-.75.75h-8.5a.75.75 0 0 1-.75-.75V3.5A.75.75 0 0 1 6 2.75zM11 3v4h4M8 10.5h5M8 13.5h3.5");
const ChatIcon = () => icon("M4 4h12a1 1 0 0 1 1 1v7.5a1 1 0 0 1-1 1H9.5L6 16.5v-3H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z");
const LockIcon = () => icon("M5.5 9h9a.75.75 0 0 1 .75.75v6.5a.75.75 0 0 1-.75.75h-9a.75.75 0 0 1-.75-.75v-6.5A.75.75 0 0 1 5.5 9zM7 9V6.5a3 3 0 0 1 6 0V9");

/** What an allowed agent can and cannot do, one line each. */
const PERMISSIONS = [
  { Icon: DocIcon, title: "Read and write specs", detail: "Search and read specs, write drafts and new revisions." },
  { Icon: ChatIcon, title: "Comment and ask for review", detail: "Start and reply to threads, ask people to review." },
  { Icon: LockIcon, title: "Never decides", detail: "Only people approve, request changes or delete.", muted: true },
];

/** Where the browser goes back to after answering, as a host the person can check. */
const returnHost = (uri: string | undefined) => {
  try {
    return uri ? new URL(uri).host : null;
  } catch {
    return null;
  }
};

/**
 * An agent asks to act as the signed-in person. Says plainly what it will and will not be able to do,
 * and lets them pick where: every workspace (including ones they join later) or some of them. Outside
 * any workspace, so it loads `me` itself.
 */
export function Consent() {
  const search = useSearch({ strict: false }) as { client_id?: string; redirect_uri?: string };
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"allow" | "deny" | null>(null);
  const me = useMe();
  const workspaces = me.data?.workspaces;
  const [all, setAll] = useState(true);
  const [picked, setPicked] = useState<ReadonlyArray<string>>([]);
  const toggle = (slug: string) => setPicked(picked.includes(slug) ? picked.filter((s) => s !== slug) : [...picked, slug]);
  const signedOut = me.error instanceof ApiError && me.error.tag === "Unauthorized";
  const here = window.location.pathname + window.location.search;
  useEffect(() => {
    // Signed out (the session ended after the agent sent them here): sign in and start the authorization again.
    if (signedOut) window.location.replace(`/login${window.location.search}`);
    // In no workspace yet: create one, then come back here to allow the agent.
    else if (workspaces?.length === 0) window.location.replace(`/new?next=${encodeURIComponent(here)}`);
  }, [signedOut, workspaces, here]);
  const client = useQuery({
    queryKey: ["oauth-client", search.client_id],
    queryFn: async () => {
      const res = await fetch(`/api/auth/oauth2/public-client?client_id=${encodeURIComponent(search.client_id ?? "")}`);
      return res.ok ? ((await res.json()) as { client_name?: string; name?: string }) : null;
    },
  });
  const name = client.data?.client_name ?? client.data?.name ?? "An agent";

  const answer = async (accept: boolean) => {
    setBusy(accept ? "allow" : "deny");
    setError(null);
    // Allowing sets the agent's workspaces first; the consent is posted only once that worked.
    if (accept) {
      try {
        await call((api) => api.settings.grantAgent({ params: { clientId: search.client_id ?? "" }, payload: { all, workspaces: all ? [] : picked } }));
      } catch (err) {
        setBusy(null);
        return setError(err instanceof Error ? err.message : String(err));
      }
    }
    const result = await authClient.$fetch<{ url?: string; redirect_uri?: string }>("/oauth2/consent", {
      method: "POST",
      body: { accept, oauth_query: window.location.search.slice(1) },
    });
    if (result.error) {
      setBusy(null);
      return setError(result.error.message ?? "Something went wrong.");
    }
    const url = result.data?.url ?? result.data?.redirect_uri;
    if (url) window.location.href = url;
    else setBusy(null);
  };

  if (me.isLoading || signedOut || !me.data || !workspaces?.length) return me.error && !signedOut ? <Problem error={me.error} /> : <Loading />;
  const none = !all && picked.length === 0;
  const host = returnHost(search.redirect_uri);

  return (
    <AuthLayout>
      <div className="consent">
        <header className="consent-head">
          <span className="consent-logos" aria-hidden="true">
            <ClientLogo clientName={name} />
            <span className="consent-link" />
            <span className="consent-specline"><i /></span>
          </span>
          <h1><b>{name}</b> wants to work as you</h1>
          <p className="consent-who">
            <Avatar seed={me.data.email} size={20} />
            <span>Signed in as <b>{me.data.name}</b><span className="consent-email"> · {me.data.email}</span></span>
          </p>
        </header>

        <fieldset className="consent-section consent-scope" disabled={busy !== null}>
          <legend>Workspaces</legend>
          <label className="consent-option">
            <input type="radio" name="scope" checked={all} onChange={() => setAll(true)} />
            <span><b>All workspaces</b><small>Every workspace you are in, and ones you join later.</small></span>
          </label>
          <label className="consent-option">
            <input type="radio" name="scope" checked={!all} onChange={() => setAll(false)} />
            <span><b>Only select workspaces</b><small>You tell it which one to use when you ask it for something.</small></span>
          </label>
          {all ? null : (
            <div className="consent-picks" role="group" aria-label="Workspaces it can work in">
              {workspaces.map((m) => (
                <label key={m.workspace.id}>
                  <Avatar seed={m.workspace.id} size={22} />
                  <span>{m.workspace.name}</span>
                  <input type="checkbox" checked={picked.includes(m.workspace.slug)} onChange={() => toggle(m.workspace.slug)} />
                </label>
              ))}
            </div>
          )}
        </fieldset>

        <section className="consent-section" aria-labelledby="consent-perms">
          <h2 id="consent-perms">It acts as you, marked “via agent”</h2>
          <ul className="consent-perms">
            {PERMISSIONS.map(({ Icon, title, detail, muted }) => (
              <li key={title} data-muted={muted ? "" : undefined}>
                <span className="consent-icon"><Icon /></span>
                <span><b>{title}</b><small>{detail}</small></span>
              </li>
            ))}
          </ul>
        </section>

        {error ? <p className="error-text" role="alert">{error}</p> : null}
        <footer className="consent-actions">
          <button type="button" className="btn" disabled={busy !== null} onClick={() => void answer(false)}>{busy === "deny" ? "Denying…" : "Deny"}</button>
          <button type="button" className="btn fill" disabled={busy !== null || none} onClick={() => void answer(true)}>{busy === "allow" ? "Allowing…" : "Allow"}</button>
        </footer>
      </div>
      <p className="consent-fine">
        {host ? <>Allowing takes you back to <b>{host}</b>. </> : null}
        You can disconnect it from a workspace any time in Settings → Agents. Deny does not disconnect an agent you allowed earlier.
      </p>
    </AuthLayout>
  );
}
