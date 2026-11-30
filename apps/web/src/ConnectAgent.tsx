import type { ConnectedAgent } from "@specline/contract";
import { Button, Celebrate, CopyField, Loading, Mark, Problem, Steps } from "@specline/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AGENTS, type AgentSetup, agentSetup } from "./agents";
import { useAgents } from "./documents";

/** An agent's monogram tile. */
const AgentTile = ({ agent }: { agent: AgentSetup }) => (
  <span className="agent-tile" data-tone={agent.tone} aria-hidden="true">{agent.mono}</span>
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

/** The agent and specline with a line between: a dot travels along it while waiting, it turns green once connected. */
function Wire({ agent, state }: { agent: AgentSetup; state: "waiting" | "connected" }) {
  return (
    <div className="ob-wire-row" data-state={state} aria-hidden="true">
      <AgentTile agent={agent} />
      <span className="ob-wire"><i /></span>
      <span className="agent-tile ob-mark"><Mark /></span>
    </div>
  );
}

/**
 * Connecting an agent, one step at a time: pick the agent and add specline to it, sign in and allow it (the page notices by itself), then try a first prompt. `onDone` after the last step.
 */
export function ConnectAgent({ title, onDone }: { title?: ReactNode; onDone: () => void }) {
  const [step, setStep] = useState(0);
  // Each step rises in when you move to it; the first one arrives with its page.
  const [moved, setMoved] = useState(false);
  const goTo = (next: number) => {
    setMoved(true);
    setStep(next);
  };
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
      goTo(2);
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
        <h2>{title ?? "Connect your agent"}</h2>
        <p>Agents write specs here over MCP. You read, comment and approve.</p>
        <Steps steps={STEPS} current={step} label="Connecting your agent" />
      </header>

      <div className="ob-panel" key={step} ref={panel} tabIndex={-1} data-moved={moved || undefined}>
        {step === 0 ? (
          <>
            <fieldset className="agent-picker">
              <legend className="visually-hidden">Your agent</legend>
              {AGENTS.map((a) => (
                <label key={a.id} className="agent-option">
                  <input
                    type="radio"
                    name="agent"
                    value={a.id}
                    checked={a.id === agent.id}
                    onChange={() => {
                      setAgent(a);
                      remember(a);
                    }}
                  />
                  <AgentTile agent={a} />
                  <span>{a.name}</span>
                </label>
              ))}
            </fieldset>
            <h3>Add specline to {name}</h3>
            <CopyField multiline={!agent.command || undefined} text={agent.setup(mcpUrl, "specline")} label={agent.command ? "Copy the command" : agent.id === "other" ? "Copy the address" : "Copy the configuration"} />
            <p className="quiet">{agent.next}</p>
            <div className="actions">
              <Button variant="fill" onClick={() => goTo(1)}>I've added it</Button>
            </div>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <Wire agent={agent} state="waiting" />
            <h3>Now use it once</h3>
            <p>
              When {name} opens this site in your browser, sign in and click <b>Allow</b>. If it has not yet, ask it
              something like <q>list my specline specs</q>. It acts as you, marked “via agent”, and can never approve or delete.
            </p>
            <p className="quiet">
              An agent works in one workspace. One you already allowed is not asked again, so to use it in a second
              workspace, add it again there under another name, for example{" "}
              <code>{agent.command ? agent.setup(mcpUrl, "specline-acme") : "specline-acme"}</code>.
            </p>
            <p className="ob-waiting" role="status"><i aria-hidden="true" />Waiting for {name} to connect…</p>
            <div className="actions">
              <Button onClick={() => goTo(0)}>Back</Button>
            </div>
          </>
        ) : null}

        {step === 2 && connected ? (
          <>
            <Wire agent={agent} state="connected" />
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
          </>
        ) : null}
      </div>
    </section>
  );
}
