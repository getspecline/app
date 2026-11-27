# Context prompts

Proposal, not built. Decide the open questions at the end before anyone implements it.

## What it is

A workspace keeps a small set of named texts that agents pull through MCP before they write. Today the only such text is the built-in guide (`get_guide`, `write_spec`), which is the same for every workspace. Context prompts add what only this team knows.

## Which prompts

Start with three kinds. Each is one Markdown text an admin edits in Settings.

| Prompt | What it holds | When an agent reads it |
| --- | --- | --- |
| **Project** | What the product is, who uses it, the vocabulary, the repositories and where things live, links to the roadmap. | Always, before writing or revising anything. |
| **Writing a spec** | Team rules on top of the built-in guide: required sections, how much detail, what reviewers reject, examples of good specs to imitate. | When starting a new spec. |
| **Writing research** | The same for research documents. | When starting research. |

Later candidates, only once someone asks for them: **Revising after review** (how to answer comments, when to push back), **Implementing a spec** (branching, testing and PR rules for the agent that builds from Instructions), and prompts per area of the spec tree (for example everything under "Payments").

The built-in guide stays in code and is not editable. Workspace prompts add to it and cannot replace the file format, because the renderer depends on it.

## How agents get them

- `get_context` MCP tool: returns Project plus the prompt for the task (`task: "spec" | "research"`). The server instructions tell agents to call it together with `get_guide`.
- The existing `write_spec` MCP prompt (the `/mcp__specline__write_spec` command) includes the same text, so people who start from the slash command get it without a tool call.
- Agents cannot change prompts. Only admins can, in the web app.

## What it needs

- One table: workspace prompt (`key`, `body`, `updated_by`, `updated_at`), one row per kind.
- Two endpoints: list, save (admin only).
- A "Prompts" section in Settings with one editor per kind and a note showing what the agent receives.
- `get_context` tool and the change to `write_spec`.

## Open questions

1. Is one Project text enough, or do you want it split (product, codebase, glossary) from the start?
2. Should prompts be versioned like specs, so you can see what an agent was told when it wrote revision 3?
3. Should a spec be able to attach extra context for the agent that implements it, or is the Instructions part enough?
4. Do you want per-area prompts in the first version?
