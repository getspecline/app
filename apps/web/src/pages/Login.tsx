import { useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "../auth";
import { safeNext } from "../next";
import { coverWithSplash } from "../splash";
import { AuthLayout, Field } from "@specline/ui";

/** Why Google sign-in sent the visitor back here, by the code Better Auth adds as `error`. */
const googleError = (code: string) =>
  code === "account_not_linked"
    ? "An account with this email already exists. Sign in with its password, or reset the password, to confirm the email. Google sign-in works for it after that."
    : "Google sign-in did not work. Try again.";

/**
 * Sign in with email and password, or with Google when the server has it.
 * Agents connecting over MCP are sent here too, and continue to the consent page afterwards.
 */
export function Login() {
  // `verify`: sent here from an email confirmation link, which `next` goes back to once signed in.
  const search = useSearch({ strict: false }) as { next?: string; verify?: string; error?: string };
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(search.error ? googleError(search.error) : null);
  const [busy, setBusy] = useState(false);

  const methods = useQuery({
    queryKey: ["sign-in-methods"],
    queryFn: async () => {
      const res = await fetch("/api/sign-in-methods");
      return res.ok ? ((await res.json()) as { demo: boolean; google: boolean }) : { demo: false, google: false };
    },
  });
  const demo = methods.data?.demo ?? false;
  const google = methods.data?.google ?? false;

  /** The agent authorization waiting on this sign-in, if one is. */
  const agentAuthorization = () => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has("client_id") || !params.has("response_type")) return null;
    for (const name of ["exp", "sig", "next", "error"]) params.delete(name);
    return `/api/auth/oauth2/authorize?${params}`;
  };

  /** Where the visitor was going, on this site. */
  const nextPage = () => {
    const next = safeNext(search.next, window.location.origin);
    return next && !next.startsWith("/login") ? next : "/";
  };

  /** Where to go once signed in: back into an agent's authorization if one is waiting, else where the visitor was going. */
  const continueAfterSignIn = async (from: Element | null) => {
    const authorization = agentAuthorization();
    if (authorization) return void (window.location.href = authorization);
    await coverWithSplash(from);
    // A fresh load, so nothing cached while signed out carries over.
    window.location.assign(nextPage());
  };

  /** Leaves for Google, which comes back to where signing in would go, or here with an `error`. */
  const signInWithGoogle = async () => {
    setBusy(true);
    setError(null);
    const here = new URLSearchParams(window.location.search);
    here.delete("error");
    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL: agentAuthorization() ?? nextPage(),
      errorCallbackURL: `/login${here.size ? `?${here}` : ""}`,
    });
    if (result.error) {
      setBusy(false);
      setError(result.error.message ?? googleError(""));
    }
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
      {demo || google ? (
        <div className="auth-options">
          {demo ? (
            <>
              <button className="btn fill" type="button" disabled={busy} onClick={(e) => void signInAsDemo(e.currentTarget)}>Continue as demo user</button>
              <small>A shared demo account, no password needed.</small>
            </>
          ) : null}
          {google ? <button className="btn" type="button" disabled={busy} onClick={() => void signInWithGoogle()}>Continue with Google</button> : null}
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
        <button className={demo ? "btn" : "btn fill"} type="submit" disabled={busy}>{busy ? "One moment…" : creating ? "Create account" : "Sign in"}</button>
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
