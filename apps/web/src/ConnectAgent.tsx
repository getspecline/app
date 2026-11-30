import type { ConnectedAgent } from "@specline/contract";
import { Button, Celebrate, CopyField, Loading, Mark, Problem, Steps } from "@specline/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useAgents } from "./documents";

type Client = "claude" | "cursor" | "vscode" | "other";

const Glyph = ({ client }: { client: Client }) => (
  <span className="glyph" data-client={client} aria-hidden="true">
    <svg viewBox="0 0 24 24">
      {client === "claude" ? <path d="M5 7l5 5-5 5M12 17h7" /> : null}
      {client === "cursor" ? <path d="M6 4l12 7-5.5 1.5L10 18z" /> : null}
      {client === "vscode" ? <path d="M9 5c-2 0-2 1.5-2 3s-.5 3-2 4c1.5 1 2 2.5 2 4s0 3 2 3M15 5c2 0 2 1.5 2 3s.5 3 2 4c-1.5 1-2 2.5-2 4s0 3-2 3" /> : null}
      {client === "other" ? <path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4" /> : null}
    </svg>
  </span>
);

const CLIENTS: ReadonlyArray<{ id: Client; name: string; note: string }> = [
  { id: "claude", name: "Claude Code", note: "One command in your terminal" },
  { id: "cursor", name: "Cursor", note: "Add it to mcp.json" },
  { id: "vscode", name: "VS Code", note: "One command in your terminal" },
  { id: "other", name: "Another MCP client", note: "Any client with remote MCP" },
];

function Instructions({ client, mcpUrl }: { client: Client; mcpUrl: string }) {
  if (client === "claude") {
    return (
      <>
        <p>Run this in your terminal:</p>
        <CopyField text={`claude mcp add --transport http specline ${mcpUrl}`} label="Copy the command" />
      </>
    );
  }
  if (client === "cursor") {
    return (
      <>
        <p>Open <b>Cursor Settings → MCP → Add new MCP server</b>, or paste this into <code>~/.cursor/mcp.json</code>:</p>
        <CopyField multiline text={JSON.stringify({ mcpServers: { specline: { url: mcpUrl } } }, null, 2)} label="Copy the configuration" />
      </>
    );
  }
  if (client === "vscode") {
    return (
      <>
        <p>Run this in your terminal:</p>
        <CopyField text={`code --add-mcp '${JSON.stringify({ name: "specline", type: "http", url: mcpUrl })}'`} label="Copy the command" />
      </>
    );
  }
  return (
    <>
      <p>Add a remote MCP server (Streamable HTTP) with this address:</p>
      <CopyField text={mcpUrl} label="Copy the address" />
      <p className="quiet">Clients that take a JSON configuration:</p>
      <CopyField multiline text={JSON.stringify({ mcpServers: { specline: { type: "http", url: mcpUrl } } }, null, 2)} label="Copy the configuration" />
    </>
  );
}

const FIRST_PROMPT = "Use specline to write a spec for <your idea>. Follow its guide, and ask me to review it when the draft is ready.";
const STEPS = ["Choose", "Add", "Connect", "Try it"];

/** The agent and specline with a line between: a dot travels along it while waiting, it turns green once connected. */
function Wire({ client, state }: { client: Client; state: "idle" | "waiting" | "connected" }) {
  return (
    <div className="ob-wire-row" data-state={state} aria-hidden="true">
      <Glyph client={client} />
      <span className="ob-wire"><i /></span>
      <span className="glyph ob-mark"><Mark /></span>
    </div>
  );
}

/**
 * Connecting an agent, one step at a time: choose the client, add specline to it, use it once to sign
 * in and allow it (the page notices by itself), then try a first prompt. `onDone` after the last step.
 */
export function ConnectAgent({ title, onDone, onClose }: { title?: ReactNode; onDone: () => void; onClose?: () => void }) {
  const [step, setStep] = useState(0);
  const [client, setClient] = useState<Client>("claude");
  const [connected, setConnected] = useState<ConnectedAgent | null>(null);
  const agents = useAgents(!connected);
  // The agents that were already there when this opened; a new one is the one we are waiting for.
  const known = useRef<Set<string> | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  useEffect(() => {
    if (!agents.data) return;
    if (!known.current) {
      known.current = new Set(agents.data.agents.map((a) => a.clientId));
      return;
    }
    if (connected) return;
    const fresh = agents.data.agents.find((a) => !known.current!.has(a.clientId));
    if (fresh) {
      setConnected(fresh);
      setStep(3);
    }
  }, [agents.data, connected]);

  // Keyboard and screen reader users land on the new step.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    panel.current?.focus({ preventScroll: true });
  }, [step]);

  if (agents.isLoading) return <section className="onboard"><Loading inline label="Loading the connection details…" /></section>;
  if (agents.error) return <section className="onboard"><Problem inline error={agents.error} /></section>;
  const { mcpUrl } = agents.data!;
  const clientName = CLIENTS.find((c) => c.id === client)!.name;

  return (
    <section className="onboard" aria-label="Connect your agent">
      <header className="onboard-head">
        <div>
          <h2>{title ?? "Connect your agent"}</h2>
          <p>Agents write specs here over MCP. You read, comment and approve.</p>
        </div>
        <Steps steps={STEPS} current={step} label="Connecting your agent" />
        {onClose ? (
          <button type="button" className="icon-button onboard-close" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
          </button>
        ) : null}
      </header>

      <div className="ob-panel" key={step} ref={panel} tabIndex={-1}>
        {step === 0 ? (
          <>
            <h3>Which agent do you use?</h3>
            <div className="ob-clients">
              {CLIENTS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="ob-client"
                  aria-pressed={client === c.id}
                  onClick={() => {
                    setClient(c.id);
                    setStep(1);
                  }}
                >
                  <Glyph client={c.id} />
                  <b>{c.name}</b>
                  <small>{c.note}</small>
                </button>
              ))}
            </div>
          </>
        ) : null}

        {step === 1 ? (
          <div className="ob-split">
            <div className="ob-copy">
              <h3>Add specline to {clientName}</h3>
              <Instructions client={client} mcpUrl={mcpUrl} />
              <div className="actions">
                <Button variant="fill" onClick={() => setStep(2)}>I've added it</Button>
                <Button onClick={() => setStep(0)}>Back</Button>
              </div>
            </div>
            <Wire client={client} state="idle" />
          </div>
        ) : null}

        {step === 2 ? (
          <div className="ob-split">
            <div className="ob-copy">
              <h3>Now use it once</h3>
              <p>
                Ask {clientName} something like <q>list my specline specs</q>. It opens this site in your browser:
                sign in and click <b>Allow</b>. It acts as you, marked “via agent”, and can never approve or delete.
              </p>
              <p>
                An agent works in one workspace. One you already allowed is not asked again, so to use it in a second
                workspace, add it again there under another name, for example <code>claude mcp add --transport http specline-acme {mcpUrl}</code>.
              </p>
              <p className="ob-waiting" role="status"><i aria-hidden="true" />Waiting for {clientName} to connect…</p>
              <div className="actions">
                <Button onClick={() => setStep(1)}>Back</Button>
              </div>
            </div>
            <Wire client={client} state="waiting" />
          </div>
        ) : null}

        {step === 3 && connected ? (
          <div className="ob-split">
            <div className="ob-copy">
              <Celebrate>
                <h3 className="ob-done" role="status">{connected.name} is connected</h3>
              </Celebrate>
              <p>Try your first spec. Tell it what you want specified:</p>
              <CopyField text={FIRST_PROMPT} label="Copy the prompt" />
              {connected.clientName.startsWith("Claude Code") ? (
                <p className="quiet">Or run the <code>/mcp__specline__write_spec</code> command. The draft shows up on your dashboard, waiting for your review.</p>
              ) : (
                <p className="quiet">The draft shows up on your dashboard, waiting for your review.</p>
              )}
              <div className="actions">
                <Button variant="fill" onClick={onDone}>Done</Button>
              </div>
            </div>
            <Wire client={client} state="connected" />
          </div>
        ) : null}
      </div>
    </section>
  );
}
