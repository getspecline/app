import type { ConnectedAgent } from "@specline/contract";
import { Button, Celebrate, CopyField, Loading, Mark, Problem, Steps, Tabs } from "@specline/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AGENTS, type AgentSetup, agentSetup } from "./agents";
import { useAgents } from "./documents";

type Glyph = AgentSetup["glyph"];

const Glyph = ({ glyph }: { glyph: Glyph }) => (
  <span className="glyph" data-client={glyph} aria-hidden="true">
    <svg viewBox="0 0 24 24">
      {glyph === "terminal" ? <path d="M5 7l5 5-5 5M12 17h7" /> : null}
      {glyph === "cursor" ? <path d="M6 4l12 7-5.5 1.5L10 18z" /> : null}
      {glyph === "vscode" ? <path d="M9 5c-2 0-2 1.5-2 3s-.5 3-2 4c1.5 1 2 2.5 2 4s0 3 2 3M15 5c2 0 2 1.5 2 3s.5 3 2 4c-1.5 1-2 2.5-2 4s0 3-2 3" /> : null}
      {glyph === "other" ? <path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4" /> : null}
    </svg>
  </span>
);

const AGENT_KEY = "specline.agent";

function rememberedAgent(): AgentSetup {
  try {
    return agentSetup(localStorage.getItem(AGENT_KEY));
  } catch {
    return agentSetup(null);
  }
}

function remember(agent: AgentSetup) {
  try {
    localStorage.setItem(AGENT_KEY, agent.id);
  } catch {
    // Without storage the choice just isn't remembered.
  }
}

const FIRST_PROMPT = "Use specline to write a spec for <your idea>. Follow its guide, and ask me to review it when the draft is ready.";
const STEPS = ["Add", "Connect", "Try it"];
const TABS = AGENTS.map((a) => ({ key: a.id, label: a.name }));

/** The agent and specline with a line between: a dot travels along it while waiting, it turns green once connected. */
function Wire({ glyph, state }: { glyph: Glyph; state: "idle" | "waiting" | "connected" }) {
  return (
    <div className="ob-wire-row" data-state={state} aria-hidden="true">
      <Glyph glyph={glyph} />
      <span className="ob-wire"><i /></span>
      <span className="glyph ob-mark"><Mark /></span>
    </div>
  );
}

/**
 * Connecting an agent, one step at a time: pick the agent and add specline to it, sign in and allow it (the page notices by itself), then try a first prompt. `onDone` after the last step.
 */
export function ConnectAgent({ title, onDone, onClose }: { title?: ReactNode; onDone: () => void; onClose?: () => void }) {
  const [step, setStep] = useState(0);
  const [agent, setAgent] = useState(rememberedAgent);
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
      setStep(2);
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
  const name = agent.id === "other" ? "your agent" : agent.name;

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
          <div className="ob-split">
            <div className="ob-copy">
              <h3>Add specline to {name}</h3>
              <Tabs
                variant="soft"
                label="Your agent"
                items={TABS}
                selected={agent.id}
                onSelect={(id) => {
                  const next = agentSetup(id);
                  setAgent(next);
                  remember(next);
                }}
              />
              <CopyField multiline={!agent.command || undefined} text={agent.setup(mcpUrl, "specline")} label={agent.command ? "Copy the command" : agent.id === "other" ? "Copy the address" : "Copy the configuration"} />
              <p className="quiet">{agent.next}</p>
              <div className="actions">
                <Button variant="fill" onClick={() => setStep(1)}>I've added it</Button>
              </div>
            </div>
            <Wire glyph={agent.glyph} state="idle" />
          </div>
        ) : null}

        {step === 1 ? (
          <div className="ob-split">
            <div className="ob-copy">
              <h3>Now use it once</h3>
              <p>
                When {name} opens this site in your browser, sign in and click <b>Allow</b>. If it has not yet, ask it
                something like <q>list my specline specs</q>. It acts as you, marked “via agent”, and can never approve or delete.
              </p>
              <p>
                An agent works in one workspace. One you already allowed is not asked again, so to use it in a second
                workspace, add it again there under another name, for example{" "}
                <code>{agent.command ? agent.setup(mcpUrl, "specline-acme") : "specline-acme"}</code>.
              </p>
              <p className="ob-waiting" role="status"><i aria-hidden="true" />Waiting for {name} to connect…</p>
              <div className="actions">
                <Button onClick={() => setStep(0)}>Back</Button>
              </div>
            </div>
            <Wire glyph={agent.glyph} state="waiting" />
          </div>
        ) : null}

        {step === 2 && connected ? (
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
            <Wire glyph={agent.glyph} state="connected" />
          </div>
        ) : null}
      </div>
    </section>
  );
}
