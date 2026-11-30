import { Button, CopyField, Field } from "@specline/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { call } from "../api";
import { useMembership } from "./Layout";

/** The workspace's name, which admins can change, and its address, which nobody can. */
export function SettingsWorkspace() {
  const { workspace, role } = useMembership()!;
  const queryClient = useQueryClient();
  const [name, setName] = useState(workspace.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = name.trim() !== "" && name.trim() !== workspace.name;

  return (
    <div className="settings-section">
      <div className="section-bar">
        <p>What everyone in this workspace sees it called, and where it lives.</p>
      </div>
      <div className="address">
        {role === "admin" ? (
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                await call((api) => api.workspaces.renameWorkspace({ payload: { name: name.trim() } }));
                await queryClient.invalidateQueries({ queryKey: ["me"] });
              } catch (err) {
                setError(err instanceof Error ? err.message : String(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="Name"><input className="input" name="name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            {error ? <p className="error-text" role="alert">{error}</p> : null}
            <div className="actions">
              <Button variant="fill" type="submit" disabled={busy || !changed}>{busy ? "Saving…" : "Save"}</Button>
            </div>
          </form>
        ) : (
          <>
            <h3>Name</h3>
            <p>{workspace.name}</p>
          </>
        )}
      </div>
      <div className="address">
        <h3>Address</h3>
        <CopyField text={`${window.location.origin}/${workspace.slug}`} label="Copy the address" />
        <p className="auth-note small">The address cannot be changed.</p>
      </div>
    </div>
  );
}
