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
 * The agent registers the server and runs its own login command, which opens the browser for the person to confirm;
 * it cannot use the new tools before it reloads, so the prompt asks it to say how.
 */
export function setupPrompt(mcpUrl: string, name: string): string {
  return [
    `Set up the "${name}" MCP server for me now, for all my projects: a remote server at ${mcpUrl} (Streamable HTTP, OAuth). Do every step yourself without asking me first:`,
    `1. Register it. If a server named "${name}" already points at that address, keep it. Otherwise add it with your own "mcp add" command at user scope, or edit your MCP configuration file and keep the servers already in it.`,
    `2. Sign in. Run your own MCP login command for "${name}" (for example "claude mcp login ${name}", "codex mcp login ${name}" or "opencode mcp auth ${name}"). It opens my browser to confirm; wait for it to finish.`,
    `3. Check that "${name}" now shows as connected.`,
    `Then tell me in one line how to reload you so its tools appear. Only if you have no login command, tell me how to sign in instead.`,
  ].join("\n");
}

export const SKILLS_ARCHIVE = "specline-skills.zip";

/** Use this installation's public bundle, without passing any workspace or sign-in details. */
export function skillsPrompt(mcpUrl: string): string {
  const url = new URL(SKILLS_ARCHIVE, new URL(mcpUrl).origin).href;
  return [
    "Install specline-write-spec and specline-review-spec in your user-level skills directory for all my projects. If you don’t support skills, stop and tell me.",
    `Download ${url} to a temporary directory, inspect it and extract both folders with all references and assets.`,
    "Skip identical installs and ask before replacing anything different. Leave project files and MCP settings unchanged.",
    "Verify both installed SKILL.md files and their references, then tell me how to activate and use each skill.",
  ].join("\n");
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

export const DISCOVERY_ARCHIVE = "specline-discover.zip";

export function discoveryInstall(origin: string) {
  const url = new URL(DISCOVERY_ARCHIVE, new URL(origin).origin).href;
  return [
    "Install specline-discover in your user-level skills directory. If you don’t support skills, stop and tell me.",
    `Download ${url} to a temporary directory, inspect it and extract the specline-discover folder.`,
    "Skip an identical install and ask before replacing anything different. Leave project files and MCP settings unchanged.",
    "Verify SKILL.md and explain how to activate the skill. Do not start discovery yet.",
  ].join("\n");
}
