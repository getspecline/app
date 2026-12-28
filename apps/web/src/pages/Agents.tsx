import type { ConnectedAgent } from "@specline/contract";
import { Button, ConfirmDialog, EditableText, formatDate, Loading, PageHead, Problem, usedAgo } from "@specline/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { ClientLogo } from "../AgentLogo";
import { call } from "../api";
import { ConnectAgent, InstallSkills } from "../ConnectAgent";
import { useAgents } from "../documents";
import { useWorkspaceSlug } from "../workspace";

/** This person's agents, from the account menu: rename, disconnect, and connecting another one. */
export function Agents() {
  const agents = useAgents();
  const workspace = useWorkspaceSlug();
  const queryClient = useQueryClient();
  // Starts the connect steps over after each agent is connected.
  const [round, setRound] = useState(0);
  const [disconnecting, setDisconnecting] = useState<ConnectedAgent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["agents"] }), queryClient.invalidateQueries({ queryKey: ["team"] })]);

  if (agents.isLoading) return <Loading />;
  if (agents.error) return <Problem error={agents.error} />;
  const { agents: mine, mcpUrl } = agents.data!;

  return (
    <>
    <PageHead title="Your agents" note="Agents write specs as you, marked “via agent”. They can never approve, request changes or delete." />
    <div className="wrap">
      <h2 className="group-title">Connected</h2>
      {mine.length ? (
        <ul className="agent-rows">
          {mine.map((a) => (
            <li key={a.clientId} className="agent-row">
              <ClientLogo clientName={a.clientName} />
              <div className="agent-who">
                <EditableText
                  value={a.name}
                  label={a.name}
                  maxLength={60}
                  onSave={async (next) => {
                    // Naming it back to what the client calls itself clears the custom name.
                    await call((api) => api.settings.renameAgent({ params: { clientId: a.clientId }, payload: { name: next === a.clientName ? null : next } }));
                    await refresh();
                  }}
                />
                <small>{a.name === a.clientName ? "" : `${a.clientName} · `}Connected {formatDate(a.connectedAt)} · {usedAgo(a.lastUsedAt)}</small>
              </div>
              <Button small onClick={() => { setError(null); setDisconnecting(a); }} aria-label={`Disconnect ${a.name} (connected ${formatDate(a.connectedAt)})`}>Disconnect</Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">No agent is connected yet. Connect one below to let it write specs for you.</p>
      )}

      {mine.length > 0 && <InstallSkills mcpUrl={mcpUrl} />}
      <ConnectAgent
        key={round}
        title={mine.length ? "Connect another agent" : "Connect an agent"}
        onDone={() => {
          setRound(round + 1);
          void refresh();
        }}
      />
      {mine.length === 0 && <InstallSkills mcpUrl={mcpUrl} />}

      <p className="quiet agents-help">
        What your agent is told, and everything a spec can contain, is in{" "}
        <Link to="/$workspace/help" params={{ workspace }} search={{ topic: "agents" }}>Help</Link>.
      </p>

      <ConfirmDialog
        open={disconnecting !== null}
        title={`Disconnect ${disconnecting?.name ?? ""}?`}
        confirmLabel="Disconnect"
        busy={busy}
        error={error}
        onCancel={() => setDisconnecting(null)}
        onConfirm={async () => {
          if (!disconnecting) return;
          setBusy(true);
          setError(null);
          try {
            await call((api) => api.settings.disconnectAgent({ params: { clientId: disconnecting.clientId } }));
            await refresh();
            setDisconnecting(null);
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <p>It stops working in this workspace at once, and keeps working in any others you allowed. What it wrote keeps its name, and you can connect it again any time.</p>
      </ConfirmDialog>
      <div className="list-end" />
    </div>
    </>
  );
}
