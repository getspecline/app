import { describe, expect, it } from "vitest";
import { AGENTS, agentForClient, agentSetup, setupPrompt, shellQuote, skillsPrompt } from "./agents";

const url = "https://specline.example/mcp";
const setup = (id: string, mcpUrl = url, name = "specline") => agentSetup(id).setup(mcpUrl, name);

describe("agent setup", () => {
  it("gives each agent its documented command or configuration", () => {
    expect(setup("claude")).toBe("claude mcp add --transport http --scope user specline https://specline.example/mcp && claude mcp login specline");
    expect(setup("codex")).toBe("codex mcp add specline --url https://specline.example/mcp && codex mcp login specline");
    expect(JSON.parse(setup("cursor"))).toEqual({ mcpServers: { specline: { url } } });
    expect(setup("gemini")).toBe("gemini mcp add --transport http --scope user specline https://specline.example/mcp");
    expect(setup("vscode")).toBe(`code --add-mcp '{"name":"specline","type":"http","url":"https://specline.example/mcp"}'`);
    expect(setup("opencode")).toBe("opencode mcp add specline --url https://specline.example/mcp --global && opencode mcp auth specline");
    expect(setup("amp")).toBe("amp mcp add specline https://specline.example/mcp");
    expect(setup("other")).toBe(url);
  });

  it("uses the given name, for a second workspace", () => {
    expect(setup("claude", url, "specline-acme")).toBe("claude mcp add --transport http --scope user specline-acme https://specline.example/mcp && claude mcp login specline-acme");
    expect(JSON.parse(setup("cursor", url, "specline-acme"))).toEqual({ mcpServers: { "specline-acme": { url } } });
  });

  it("quotes an address the shell would otherwise read", () => {
    const odd = "https://x.example/mcp?a=1&b=it's here";
    const quoted = `'https://x.example/mcp?a=1&b=it'\\''s here'`;
    expect(setup("claude", odd)).toBe(`claude mcp add --transport http --scope user specline ${quoted} && claude mcp login specline`);
    expect(setup("codex", odd)).toBe(`codex mcp add specline --url ${quoted} && codex mcp login specline`);
    expect(setup("gemini", odd)).toBe(`gemini mcp add --transport http --scope user specline ${quoted}`);
    expect(setup("opencode", odd)).toBe(`opencode mcp add specline --url ${quoted} --global && opencode mcp auth specline`);
    expect(setup("amp", odd)).toBe(`amp mcp add specline ${quoted}`);
    expect(setup("vscode", odd)).toBe(`code --add-mcp '{"name":"specline","type":"http","url":"https://x.example/mcp?a=1&b=it'\\''s here"}'`);
  });

  it("leaves plain words bare and single-quotes the rest", () => {
    expect(shellQuote("http://localhost:1337/mcp")).toBe("http://localhost:1337/mcp");
    expect(shellQuote("")).toBe("''");
    expect(shellQuote("$(rm -rf ~)")).toBe("'$(rm -rf ~)'");
    expect(shellQuote("a;b|c`d`")).toBe("'a;b|c`d`'");
    expect(shellQuote("~/x")).toBe("'~/x'");
  });

  it("asks the agent to add the server and sign in itself, by name and address", () => {
    const prompt = setupPrompt(url, "specline-acme");
    expect(prompt).toContain(`the "specline-acme" MCP server`);
    expect(prompt).toContain(`a remote server at ${url}`);
    expect(prompt).toContain("keep the servers already in it");
    expect(prompt).toContain(`"claude mcp login specline-acme"`);
    expect(prompt).toContain("opens my browser to confirm");
  });

  it("installs both skills from this host without sharing sign-in or workspace details", () => {
    const prompt = skillsPrompt("https://person:pass@example.org:8080/mcp?workspace=private#token");
    expect(prompt).toContain("https://example.org:8080/specline-skills.zip");
    expect(prompt).not.toMatch(/person|pass@|private|token|\/mcp/);
    expect(prompt).toContain("specline-write-spec");
    expect(prompt).toContain("specline-review-spec");
    expect(prompt).toContain("ask before replacing");
  });

  it("falls back to the first agent for an unknown or missing choice", () => {
    expect(agentSetup("nope")).toBe(AGENTS[0]);
    expect(agentSetup(null)).toBe(AGENTS[0]);
  });
});

describe("agentForClient", () => {
  it("tells the agent from the name its client signed in with", () => {
    expect(agentForClient("Claude Code")).toBe("claude");
    expect(agentForClient("codex-mcp-client")).toBe("codex");
    expect(agentForClient("Visual Studio Code")).toBe("vscode");
    expect(agentForClient("Amp")).toBe("amp");
    expect(agentForClient("Example Tool")).toBeNull();
    expect(agentForClient("Sample app")).toBeNull();
  });
});
