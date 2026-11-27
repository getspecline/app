import { AuthLayout } from "@specline/ui";
import { useQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "../auth";

const Check = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8.5l2.5 2.5L12 5.5" /></svg>;
const Cross = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 5l6 6M11 5l-6 6" /></svg>;

/** An agent asks to act as the signed-in person. Says plainly what it will and will not be able to do. */
export function Consent() {
  const search = useSearch({ strict: false }) as { client_id?: string; scope?: string };
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"allow" | "deny" | null>(null);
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

  return (
    <AuthLayout headline={<>Your agent writes.<br />You <em>decide</em>.</>}>
      <h1>{client.isLoading ? " " : `${name} wants to work as you`}</h1>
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
      <p className="auth-note small">You can disconnect it any time in Settings → Agents.</p>
    </AuthLayout>
  );
}
