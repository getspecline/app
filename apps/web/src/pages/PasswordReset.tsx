import { Link, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "../auth";
import { AuthLayout, Field } from "@specline/ui";

const headline = <>Specs your agents write.<br />Decisions <em>people</em> make.</>;

/** Asks for an email and mails a link to choose a new password. Says the same whether or not the account exists. */
export function ForgotPassword() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (form: FormData) => {
    setBusy(true);
    setError(null);
    const email = String(form.get("email"));
    const result = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
    setBusy(false);
    if (result.error) return setError(result.error.message ?? "Could not send the link.");
    setSentTo(email);
  };

  return (
    <AuthLayout headline={headline}>
      <h1>{sentTo ? "Check your email" : "Forgot your password?"}</h1>
      {sentTo ? (
        <p className="auth-note">If an account exists for {sentTo}, we sent it a link to choose a new password. The link works for an hour.</p>
      ) : (
        <>
          <p className="auth-note">We'll email you a link to choose a new one.</p>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(new FormData(e.currentTarget));
            }}
          >
            <Field label="Email"><input className="input" name="email" type="email" required autoComplete="email" /></Field>
            {error ? <p className="error-text" role="alert">{error}</p> : null}
            <button className="btn fill" type="submit" disabled={busy}>{busy ? "One moment…" : "Send link"}</button>
          </form>
        </>
      )}
      <Link className="link-button" to="/login">Back to sign in</Link>
    </AuthLayout>
  );
}

/** Where the mailed link lands, with its token: choose the new password, then sign in with it. */
export function ResetPassword() {
  const search = useSearch({ strict: false }) as { token?: string; error?: string };
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (form: FormData) => {
    setBusy(true);
    setError(null);
    const result = await authClient.resetPassword({ newPassword: String(form.get("password")), token: search.token ?? "" });
    setBusy(false);
    if (result.error) return setError(result.error.message ?? "Could not change the password.");
    setDone(true);
  };

  if (!search.token || search.error) {
    return (
      <AuthLayout headline={headline}>
        <h1>This link has expired</h1>
        <p className="auth-note">Links to reset a password work once, for an hour.</p>
        <Link className="link-button" to="/forgot-password">Send a new link</Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout headline={headline}>
      <h1>{done ? "Password changed" : "Choose a new password"}</h1>
      {done ? (
        <p className="auth-note">Sign in with your new password.</p>
      ) : (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            void submit(new FormData(e.currentTarget));
          }}
        >
          <Field label="New password" hint="At least 8 characters.">
            <input className="input" name="password" type="password" required minLength={8} autoComplete="new-password" />
          </Field>
          {error ? <p className="error-text" role="alert">{error}</p> : null}
          <button className="btn fill" type="submit" disabled={busy}>{busy ? "One moment…" : "Save password"}</button>
        </form>
      )}
      <Link className="link-button" to="/login">{done ? "Sign in" : "Back to sign in"}</Link>
    </AuthLayout>
  );
}
