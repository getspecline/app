import { useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "../auth";
import { safeNext } from "../next";
import { coverWithSplash } from "../splash";
import { AuthLayout, Field } from "@specline/ui";

/**
 * Sign in with email and password; other sign-in methods come later.
 * Agents connecting over MCP are sent here too, and continue to the consent page afterwards.
 */
export function Login() {
  // `verify`: sent here from an email confirmation link, which `next` goes back to once signed in.
  const search = useSearch({ strict: false }) as { next?: string; verify?: string };
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const demo = useQuery({
    queryKey: ["demo"],
    queryFn: async () => {
      const res = await fetch("/api/demo");
      return res.ok ? ((await res.json()) as { enabled: boolean }) : { enabled: false };
    },
  });

  /** Where to go once signed in: back into an agent's authorization if one is waiting, else where the visitor was going. */
  const continueAfterSignIn = async (from: Element | null) => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("client_id") && params.has("response_type")) {
      params.delete("exp");
      params.delete("sig");
      params.delete("next");
      window.location.href = `/api/auth/oauth2/authorize?${params}`;
      return;
    }
    const next = safeNext(search.next, window.location.origin);
    await coverWithSplash(from);
    // A fresh load, so nothing cached while signed out carries over.
    window.location.assign(next && !next.startsWith("/login") ? next : "/");
  };

  const signInAsDemo = async (from: Element) => {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/demo/sign-in", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    if (!res.ok) {
      setBusy(false);
      return setError(((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? "Could not sign in as the demo user.");
    }
    await continueAfterSignIn(from);
  };

  const submit = async (form: FormData, from: Element | null) => {
    setBusy(true);
    setError(null);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    const result = creating
      ? await authClient.signUp.email({ email, password, name: String(form.get("name")) })
      : await authClient.signIn.email({ email, password });
    if (result.error) {
      setBusy(false);
      return setError(result.error.message ?? "Could not sign in.");
    }
    const data = result.data as { url?: string; redirect?: boolean } | null;
    // During an agent's OAuth flow, Better Auth answers with where to continue.
    if (data?.url) return void (window.location.href = data.url);
    await continueAfterSignIn(from);
  };

  return (
    <AuthLayout headline={<>Specs your agents write.<br />Decisions <em>people</em> make.</>}>
      <h1>{creating ? "Create your account" : "Sign in"}</h1>
      {search.verify && !creating ? <p className="auth-note">Sign in to confirm your email.</p> : null}
      {creating ? <p className="auth-note">Create an account, then create a workspace or join one you were invited to.</p> : null}
      {demo.data?.enabled ? (
        <div className="auth-demo">
          <button className="btn fill" type="button" disabled={busy} onClick={(e) => void signInAsDemo(e.currentTarget)}>Continue as demo user</button>
          <small>A shared demo account, no password needed.</small>
        </div>
      ) : null}
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(new FormData(e.currentTarget), e.currentTarget.querySelector('[type="submit"]'));
        }}
      >
        {creating ? <Field label="Name"><input className="input" name="name" required autoComplete="name" /></Field> : null}
        <Field label="Email"><input className="input" name="email" type="email" required autoComplete="email" /></Field>
        <Field label="Password" hint={creating ? "At least 8 characters." : undefined}>
          <input className="input" name="password" type="password" required minLength={8} autoComplete={creating ? "new-password" : "current-password"} />
        </Field>
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        <button className={demo.data?.enabled ? "btn" : "btn fill"} type="submit" disabled={busy}>{busy ? "One moment…" : creating ? "Create account" : "Sign in"}</button>
      </form>
      {creating ? null : <Link className="link-button" to="/forgot-password">Forgot your password?</Link>}
      <button
        type="button"
        className="link-button"
        onClick={() => {
          setError(null);
          setCreating(!creating);
        }}
      >
        {creating ? "I already have an account" : "First time here? Create your account"}
      </button>
    </AuthLayout>
  );
}
