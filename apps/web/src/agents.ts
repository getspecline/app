/**
 * The coding agents the setup offers, and how each one adds specline: a command to paste into a terminal,
 * or a snippet for its configuration file. Each is a pure function of the MCP address and the server name,
 * checked against the agent's own documentation (links next to each).
 */

export type AgentId = "claude" | "codex" | "cursor" | "gemini" | "vscode" | "opencode" | "amp" | "other";

export interface AgentSetup {
  id: AgentId;
  name: string;
  /** False when `setup` is not a terminal command but a snippet for a configuration file, or the bare address. */
  command: boolean;
  setup: (mcpUrl: string, name: string) => string;
  /** One short line: what to do with it and what happens next. */
  next: string;
}

/** A word safe to paste into a POSIX shell: left bare when it has nothing the shell reads, otherwise single-quoted. */
export function shellQuote(word: string): string {
  if (/^[A-Za-z0-9_@+:,./-]+$/.test(word)) return word;
  return `'${word.replaceAll("'", `'\\''`)}'`;
}

export const AGENTS: ReadonlyArray<AgentSetup> = [
  {
    // https://code.claude.com/docs/en/mcp
    id: "claude",
    name: "Claude Code",
    command: true,
    setup: (url, name) => `claude mcp add --transport http --scope user ${shellQuote(name)} ${shellQuote(url)} && claude mcp login ${shellQuote(name)}`,
    next: "Run it in a terminal. It opens this site for you to sign in.",
  },
  {
    // https://learn.chatgpt.com/docs/extend/mcp?surface=cli, https://learn.chatgpt.com/docs/developer-commands?surface=cli
    id: "codex",
    name: "Codex",
    command: true,
    setup: (url, name) => `codex mcp add ${shellQuote(name)} --url ${shellQuote(url)} && codex mcp login ${shellQuote(name)}`,
    next: "Run it in a terminal. It opens this site for you to sign in.",
  },
  {
    // https://cursor.com/docs/context/mcp
    id: "cursor",
    name: "Cursor",
    command: false,
    setup: (url, name) => JSON.stringify({ mcpServers: { [name]: { url } } }, null, 2),
    next: "Put it in ~/.cursor/mcp.json (inside mcpServers if the file has one), then sign in when Cursor asks.",
  },
  {
    // https://geminicli.com/docs/tools/mcp-server/
    id: "gemini",
    name: "Gemini CLI",
    command: true,
    setup: (url, name) => `gemini mcp add --transport http --scope user ${shellQuote(name)} ${shellQuote(url)}`,
    next: "Run it in a terminal, then type /mcp auth specline in Gemini CLI to sign in.",
  },
  {
    // https://code.visualstudio.com/docs/agents/reference/mcp-configuration
    id: "vscode",
    name: "VS Code Copilot",
    command: true,
    setup: (url, name) => `code --add-mcp ${shellQuote(JSON.stringify({ name, type: "http", url }))}`,
    next: "Run it in a terminal. VS Code asks you to sign in when Copilot first uses it.",
  },
  {
    // https://opencode.ai/docs/mcp-servers/
    id: "opencode",
    name: "opencode",
    command: true,
    setup: (url, name) => `opencode mcp add ${shellQuote(name)} --url ${shellQuote(url)} --global && opencode mcp auth ${shellQuote(name)}`,
    next: "Run it in a terminal. It opens this site for you to sign in.",
  },
  {
    // https://ampcode.com/docs/customize/mcp
    id: "amp",
    name: "Amp",
    command: true,
    setup: (url, name) => `amp mcp add ${shellQuote(name)} ${shellQuote(url)}`,
    next: "Run it in a terminal. Amp opens this site for you to sign in the next time it starts.",
  },
  {
    id: "other",
    name: "Another agent",
    command: false,
    setup: (url) => url,
    next: "Add this address to your agent as a remote MCP server (Streamable HTTP, OAuth).",
  },
];

/**
 * A prompt that asks the agent to add specline to itself: the fallback when there is no command to paste,
 * or for people who would rather not touch a terminal or a configuration file.
 * The agent cannot sign in for the person or use the server before it reloads, so the prompt asks it to say how to do both.
 */
export function setupPrompt(mcpUrl: string, name: string): string {
  return `Add a remote MCP server named "${name}" at ${mcpUrl} (Streamable HTTP, OAuth sign-in) to your own configuration, for all my projects. Use your own "mcp add" command if you have one; otherwise edit your MCP configuration file and keep the servers already in it. Then tell me how to sign in and how to reload you so its tools appear.`;
}

export function agentSetup(id: string | null | undefined): AgentSetup {
  return AGENTS.find((a) => a.id === id) ?? AGENTS[0]!;
}

/** Which agent a connected client is, from the name it signed in with ("Claude Code", "Codex CLI", "Visual Studio Code"…), or null. */
export function agentForClient(clientName: string): AgentId | null {
  const name = clientName.toLowerCase();
  if (name.includes("claude")) return "claude";
  if (name.includes("codex")) return "codex";
  if (name.includes("cursor")) return "cursor";
  if (name.includes("gemini")) return "gemini";
  if (name.includes("copilot") || name.includes("visual studio code") || name.includes("vs code") || name.includes("vscode")) return "vscode";
  if (name.includes("opencode")) return "opencode";
  if (/\bamp\b/.test(name)) return "amp";
  return null;
}
