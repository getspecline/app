import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "../auth";
import { Logo } from "./Layout";

/**
 * Sign in. Locally this is email and password; Google replaces it when specline is deployed.
 * Agents connecting over MCP are sent here too, and continue to the consent page afterwards.
 */
export function Login() {
  const search = useSearch({ strict: false }) as { next?: string };
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (form: FormData) => {
    setBusy(true);
    setError(null);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    const result = creating
      ? await authClient.signUp.email({ email, password, name: String(form.get("name")) })
      : await authClient.signIn.email({ email, password });
    setBusy(false);
    if (result.error) return setError(result.error.message ?? "Could not sign in.");
    const data = result.data as { url?: string; redirect?: boolean } | null;
    // During an agent's OAuth flow, Better Auth answers with where to continue.
    if (data?.url) return void (window.location.href = data.url);
    await navigate({ to: search.next && search.next.startsWith("/") && !search.next.startsWith("/login") ? search.next : "/" });
    window.location.reload();
  };

  return (
    <div className="wrap auth-page">
      <div className="auth-card">
        <div className="brand"><Logo /> specline</div>
        <h1>{creating ? "Create your account" : "Sign in"}</h1>
        <p className="kind">Only people invited to this workspace can sign in.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(new FormData(e.currentTarget));
          }}
        >
          {creating ? <label>Name<input className="input" name="name" required autoComplete="name" /></label> : null}
          <label>Email<input className="input" name="email" type="email" required autoComplete="email" /></label>
          <label>Password<input className="input" name="password" type="password" required minLength={8} autoComplete={creating ? "new-password" : "current-password"} /></label>
          {error ? <p className="error-text">{error}</p> : null}
          <button className="btn primary" type="submit" disabled={busy}>{creating ? "Create account" : "Sign in"}</button>
        </form>
        <button className="link-button" onClick={() => setCreating(!creating)}>
          {creating ? "I already have an account" : "First time here? Create your account"}
        </button>
      </div>
    </div>
  );
}
