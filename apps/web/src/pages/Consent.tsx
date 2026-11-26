import { useQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "../auth";
import { Logo } from "./Layout";

/** An agent asks to act as the signed-in person. Says plainly what it will and will not be able to do. */
export function Consent() {
  const search = useSearch({ strict: false }) as { client_id?: string; scope?: string };
  const [error, setError] = useState<string | null>(null);
  const client = useQuery({
    queryKey: ["oauth-client", search.client_id],
    queryFn: async () => {
      const res = await fetch(`/api/auth/oauth2/public-client?client_id=${encodeURIComponent(search.client_id ?? "")}`);
      return res.ok ? ((await res.json()) as { client_name?: string; name?: string }) : null;
    },
  });
  const name = client.data?.client_name ?? client.data?.name ?? "An agent";

  const answer = async (accept: boolean) => {
    const result = await authClient.$fetch<{ url?: string; redirect_uri?: string }>("/oauth2/consent", {
      method: "POST",
      body: { accept, oauth_query: window.location.search.slice(1) },
    });
    if (result.error) return setError(result.error.message ?? "Something went wrong.");
    const url = result.data?.url ?? result.data?.redirect_uri;
    if (url) window.location.href = url;
  };

  return (
    <div className="wrap auth-page">
      <div className="auth-card">
        <div className="brand"><Logo /> specline</div>
        <h1>{name} wants to work as you</h1>
        <p>It will be able to search and read specs, write new specs and revisions, and ask people to review them. Everything it does is shown as yours, via agent.</p>
        <p>It will not be able to approve, request changes, or delete anything. Only people decide.</p>
        {error ? <p className="error-text">{error}</p> : null}
        <div className="actions">
          <button className="btn primary" onClick={() => void answer(true)}>Allow</button>
          <button className="btn" onClick={() => void answer(false)}>Deny</button>
        </div>
      </div>
    </div>
  );
}
