import { AGENT_GUIDE } from "@specline/contract";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { call } from "../api";
import { Markdown } from "../Markdown";
import { ago, Loading, PageHead, Problem } from "../ui";

export const useAgents = () =>
  useQuery({ queryKey: ["agents"], queryFn: () => call((api) => api.documents.agents()), refetchInterval: 5_000 });

function Copy({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="copy">
      <pre>{text}</pre>
      <button
        className="btn"
        onClick={async () => {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

/** The three steps from nothing to an agent writing its first spec. Shown on the Agents page and on an empty dashboard. */
export function Onboarding() {
  const agents = useAgents();
  const [client, setClient] = useState<"claude" | "other">("claude");
  if (agents.isLoading) return <Loading />;
  if (agents.error) return <Problem error={agents.error} />;
  const { mcpUrl, agents: connected } = agents.data!;
  const prompt = "Use specline to write a spec for <your idea>. Follow its guide, and ask me to review it when the draft is ready.";

  return (
    <ol className="steps">
      <li>
        <h3>Add specline to your agent</h3>
        <div className="seg" role="group" aria-label="Agent">
          <button aria-pressed={client === "claude"} onClick={() => setClient("claude")}>Claude Code</button>
          <button aria-pressed={client === "other"} onClick={() => setClient("other")}>Other MCP clients</button>
        </div>
        {client === "claude" ? (
          <>
            <p>Run this in your terminal:</p>
            <Copy text={`claude mcp add --transport http specline ${mcpUrl}`} />
          </>
        ) : (
          <>
            <p>Add a remote MCP server with this address. Clients that use a JSON config take this:</p>
            <Copy text={JSON.stringify({ mcpServers: { specline: { type: "http", url: mcpUrl } } }, null, 2)} />
          </>
        )}
      </li>
      <li>
        <h3>Sign in and allow it</h3>
        <p>The first time your agent uses specline, it opens this site in your browser. Sign in, then click Allow. It will act as you, shown as "via agent", and can never approve or delete.</p>
        {connected.length ? (
          <p className="connected">Connected: {connected.map((a) => a.name).join(", ")}</p>
        ) : (
          <p className="waiting">Waiting for your agent to connect…</p>
        )}
      </li>
      <li>
        <h3>Ask it to write a spec</h3>
        <p>Tell your agent what you want specified, for example:</p>
        <Copy text={prompt} />
        <p className="kind">In Claude Code you can also run the <code>/mcp__specline__write_spec</code> command. The draft appears on your dashboard, waiting for your review.</p>
      </li>
    </ol>
  );
}

export function Agents() {
  const agents = useAgents();
  return (
    <>
      <PageHead title="Agents" note="Agents write specs into specline over MCP. They act as you, and only people can approve." />
      <div className="wrap">
        <h2 className="group-title">Connect your agent</h2>
        <Onboarding />

        <h2 className="group-title">Your agents <span>{agents.data?.agents.length ?? ""}</span></h2>
        {agents.data?.agents.length ? (
          <ul className="rows">
            {agents.data.agents.map((a) => (
              <li key={a.name + a.connectedAt}>
                <div className="row">
                  <span className="name">{a.name}</span>
                  <span />
                  <span className="cell" />
                  <span className="cell">Connected {ago(a.connectedAt).toLowerCase()}</span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">No agent has connected yet.</p>
        )}

        <h2 className="group-title">What your agent is told</h2>
        <details className="guide">
          <summary>The guide specline gives every agent: workflow, file format and how to write a good spec</summary>
          <div className="sheet-text">
            <Markdown source={AGENT_GUIDE} />
          </div>
        </details>
        <div className="list-end" />
      </div>
    </>
  );
}
