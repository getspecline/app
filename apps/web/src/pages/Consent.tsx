import { AuthLayout, Field, Loading, Problem } from "@specline/ui";
import { useQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ApiError, call } from "../api";
import { authClient } from "../auth";
import { lastWorkspace } from "../workspace";
import { useMe } from "./Layout";

const Check = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8.5l2.5 2.5L12 5.5" /></svg>;
const Cross = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 5l6 6M11 5l-6 6" /></svg>;

/**
 * An agent asks to act as the signed-in person. Says plainly what it will and will not be able to do,
 * and in which workspace: a connection works in one only. Outside any workspace, so it loads `me` itself.
 */
export function Consent() {
  const search = useSearch({ strict: false }) as { client_id?: string; scope?: string };
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"allow" | "deny" | null>(null);
  const me = useMe();
  const workspaces = me.data?.workspaces;
  const [chosen, setChosen] = useState<string | null>(null);
  const workspace = workspaces?.find((m) => m.workspace.slug === (chosen ?? lastWorkspace())) ?? workspaces?.[0];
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
    // Allowing binds the agent to the chosen workspace first; the consent is posted only once that worked.
    if (accept) {
      try {
        const slug = workspace!.workspace.slug;
        await call((api) => api.settings.bindAgent({ params: { clientId: search.client_id ?? "" } }), { workspace: slug });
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

  if (me.isLoading || signedOut || !workspace) return me.error && !signedOut ? <Problem error={me.error} /> : <Loading />;
  const several = workspaces!.length > 1;
  const workspaceName = workspace.workspace.name;

  return (
    <AuthLayout headline={<>Your agent writes.<br />You <em>decide</em>.</>}>
      <h1>{`${name} wants to work as you${several ? "" : ` in ${workspaceName}`}`}</h1>
      {several ? (
        <Field label="Workspace">
          <select className="input" value={workspace.workspace.slug} disabled={busy !== null} onChange={(e) => setChosen(e.target.value)}>
            {workspaces!.map((m) => <option key={m.workspace.slug} value={m.workspace.slug}>{m.workspace.name}</option>)}
          </select>
        </Field>
      ) : null}
      <p className="auth-note">Everything it does shows as yours, marked “via agent”.</p>
      <div className="consent-lists">
        <section className="consent-can" aria-label="It will be able to">
          <h2>It can</h2>
          <ul>
            <li><Check />Search and read specs</li>
            <li><Check />Write new specs and revisions</li>
            <li><Check />Comment and ask people to review</li>
          </ul>
        </section>
        <section className="consent-cannot" aria-label="It will not be able to">
          <h2>It can't</h2>
          <ul>
            <li><Cross />Approve or request changes</li>
            <li><Cross />Delete anything</li>
          </ul>
        </section>
      </div>
      {error ? <p className="error-text" role="alert">{error}</p> : null}
      <div className="actions">
        <button type="button" className="btn fill" disabled={busy !== null} onClick={() => void answer(true)}>{busy === "allow" ? "Allowing…" : "Allow"}</button>
        <button type="button" className="btn" disabled={busy !== null} onClick={() => void answer(false)}>{busy === "deny" ? "Denying…" : "Deny"}</button>
      </div>
      <p className="auth-note small">It works in {workspaceName} only. You can disconnect it any time in Settings → Agents. Deny does not disconnect an agent you allowed earlier; do that there.</p>
    </AuthLayout>
  );
}
