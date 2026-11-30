import { AuthLayout, Field, Loading, Problem } from "@specline/ui";
import { useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { call } from "../api";
import { rememberWorkspace } from "../workspace";
import { useMe, useSignInRedirect } from "./Layout";

/** `next` is kept only as a path on this site: "/x", never "//host" or "/\host", which browsers read as another site. */
export const newWorkspaceSearch = (search: Record<string, unknown>): { next?: string } =>
  typeof search.next === "string" && /^\/(?![/\\])/.test(search.next) ? { next: search.next } : {};

/** Creating a workspace: its name, from which its fixed address is made. The creator becomes its admin. */
export function NewWorkspace() {
  const { next } = useSearch({ from: "/new" });
  const me = useMe();
  const signedOut = useSignInRedirect(me);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (form: FormData) => {
    setBusy(true);
    setError(null);
    try {
      const { workspace } = await call((api) => api.workspaces.createWorkspace({ payload: { name: String(form.get("name")).trim() } }));
      rememberWorkspace(workspace.slug);
      // A full load, so the new workspace starts with a clean cache.
      window.location.href = next ?? `/${encodeURIComponent(workspace.slug)}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  if (me.isLoading || signedOut) return <Loading />;
  if (me.error) return <Problem error={me.error} />;

  return (
    <AuthLayout headline={<>Specs your agents write.<br />Decisions <em>people</em> make.</>}>
      <h1>Create your workspace</h1>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(new FormData(e.currentTarget));
        }}
      >
        <Field label="Name" hint="Its address will be made from the name and cannot be changed later.">
          <input className="input" name="name" required maxLength={60} autoComplete="organization" autoFocus />
        </Field>
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        <button className="btn fill" type="submit" disabled={busy}>{busy ? "Creating…" : "Create workspace"}</button>
      </form>
    </AuthLayout>
  );
}
