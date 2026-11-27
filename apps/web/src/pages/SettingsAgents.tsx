import { AGENT_GUIDE, type ConnectedAgent } from "@specline/contract";
import { AgentMark, Button, ConfirmDialog, CopyField, EditableText, formatDate, Loading, Markdown, Problem, usedAgo } from "@specline/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { call } from "../api";
import { ConnectAgent } from "../ConnectAgent";
import { useAgents } from "../documents";

/** This person's agents: rename, disconnect, the MCP address, and connecting another one. */
export function SettingsAgents() {
  const agents = useAgents();
  const queryClient = useQueryClient();
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState<ConnectedAgent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["agents"] }), queryClient.invalidateQueries({ queryKey: ["team"] })]);

  if (agents.isLoading) return <Loading inline />;
  if (agents.error) return <Problem inline error={agents.error} />;
  const { mcpUrl, agents: mine } = agents.data!;

  return (
    <div className="settings-section">
      {connecting ? (
        <ConnectAgent
          title="Connect another agent"
          onClose={() => setConnecting(false)}
          onDone={() => {
            setConnecting(false);
            void refresh();
          }}
        />
      ) : (
        <div className="section-bar">
          <p>Agents write specs as you, marked “via agent”. They can never approve, request changes or delete.</p>
          <Button variant="fill" onClick={() => setConnecting(true)}>Connect another agent</Button>
        </div>
      )}

      <div className="address">
        <h3>MCP address</h3>
        <CopyField text={mcpUrl} label="Copy the MCP address" />
      </div>

      <h2 className="group-title">Your agents</h2>
      {mine.length ? (
        <ul className="agent-rows">
          {mine.map((a) => (
            <li key={a.clientId} className="agent-row">
              <AgentMark />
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
        <p className="empty">No agent is connected. Connect one to let it write specs for you.</p>
      )}

      <details className="guide">
        <summary>What your agent is told: the guide specline gives every agent</summary>
        <Markdown source={AGENT_GUIDE} />
      </details>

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
        <p>It stops working at once. What it wrote keeps its name, and you can connect it again any time.</p>
      </ConfirmDialog>
    </div>
  );
}
