import { AgentMark } from "@specline/ui";
import { AGENT_LOGOS } from "./agent-logos";
import { type AgentId, type AgentSetup, agentForClient } from "./agents";

/** An agent's own mark, in one colour. */
export function AgentLogo({ agent }: { agent: Pick<AgentSetup, "id"> }) {
  return (
    <svg className="agent-logo" data-agent={agent.id} viewBox="0 0 24 24" aria-hidden="true" fillRule={agent.id === "other" ? undefined : "evenodd"}>
      {AGENT_LOGOS[agent.id].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

/** A connected agent's mark, told by the name its client signed in with; a generic agent mark when it is none we know. */
export function ClientLogo({ clientName }: { clientName: string }) {
  const id: AgentId | null = agentForClient(clientName);
  return id ? <span className="agent-mark agent-mark-logo"><AgentLogo agent={{ id }} /></span> : <AgentMark />;
}
