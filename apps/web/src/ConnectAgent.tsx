import type { ConnectedAgent } from "@specline/contract";
import { Button, CopyField, Loading, Mark, Problem } from "@specline/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AgentLogo } from "./AgentLogo";
import { AGENTS, type AgentSetup, agentSetup, setupPrompt } from "./agents";
import { useAgents } from "./documents";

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

/** The agent and specline with a short line between: a dot travels along it while waiting, it turns green once connected. */
function Wire({ agent, state }: { agent: AgentSetup; state: "waiting" | "connected" }) {
  return (
    <span className="ob-wire-row" data-state={state} aria-hidden="true">
      <AgentLogo agent={agent} />
      <span className="ob-wire"><i /></span>
      <span className="ob-mark"><Mark /></span>
    </span>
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
  // Whether step 1 shows a prompt asking the agent to add specline itself, instead of the command or configuration.
  // "Another agent" has only a bare address otherwise, so it starts with the prompt.
  const [byPrompt, setByPrompt] = useState(() => agent.id === "other");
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
  const setupNoun = agent.command ? "command" : agent.id === "other" ? "address" : "configuration";
  const setupLabel = `Copy the ${setupNoun}`;

  return (
    <section className="onboard" aria-label="Connect your agent">
      <header className="onboard-head">
        <h2>{title ?? "Connect your agent"}</h2>
        <p className="onboard-step" aria-live="polite">Step {step + 1} of 3 · {STEPS[step]}</p>
      </header>

      <div className="ob-panel" key={step} ref={panel} tabIndex={-1} data-moved={moved || undefined}>
        {step === 0 ? (
          <>
            <p className="quiet">Agents write specs here over MCP, as you. You read, comment and approve. Pick yours:</p>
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
                      setByPrompt(a.id === "other");
                      remember(a);
                    }}
                  />
                  <AgentLogo agent={a} />
                  <span>{a.name}</span>
                </label>
              ))}
            </fieldset>
            {byPrompt ? (
              <CopyField multiline text={setupPrompt(mcpUrl, "specline")} label="Copy the prompt" />
            ) : (
              <CopyField multiline={!agent.command || undefined} text={agent.setup(mcpUrl, "specline")} label={setupLabel} />
            )}
            <button type="button" className="link-button" onClick={() => setByPrompt(!byPrompt)}>
              {byPrompt ? `Show the ${setupNoun} instead` : `Or ask ${name} to set it up`}
            </button>
            <div className="ob-foot">
              <p className="quiet">
                {byPrompt
                  ? `Paste it into ${name}. It may ask before changing its own settings, then tells you how to sign in and reload it.`
                  : agent.next}
              </p>
              <Button variant="fill" small onClick={() => goTo(1)}>I've added it</Button>
            </div>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <p className="ob-waiting" role="status"><Wire agent={agent} state="waiting" />Waiting for {name} to connect…</p>
            <p>
              When {name} opens this site in your browser, sign in and click <b>Allow</b>. If it has not yet, ask it
              something like <q>list my specline specs</q>. It acts as you, marked “via agent”, and can never approve or delete.
            </p>
            <p className="quiet">
              An agent works in one workspace. To use it in a second one, add it again there under another name, for example{" "}
              <code>{agent.command ? agent.setup(mcpUrl, "specline-acme") : "specline-acme"}</code>.
            </p>
            <div className="ob-foot">
              <Button small onClick={() => goTo(0)}>Back</Button>
            </div>
          </>
        ) : null}

        {step === 2 && connected ? (
          <>
            <p className="ob-done" role="status"><Wire agent={agent} state="connected" />{connected.name} is connected</p>
            <p>Try your first spec. Tell it what you want specified:</p>
            <CopyField text={FIRST_PROMPT} label="Copy the prompt" />
            <div className="ob-foot">
              <p className="quiet">
                {connected.clientName.startsWith("Claude Code") ? <>Or run <code>/mcp__specline__write_spec</code>. </> : null}
                The draft shows up on your dashboard, waiting for your review.
              </p>
              <Button variant="fill" small onClick={onDone}>Done</Button>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
