/**
 * What agents are told about specline. The MCP server sends the short version as its instructions and
 * returns the full guide from `get_guide`; the web app's Agents page shows the same text to people.
 */

export const SPEC_FORMAT = `A spec is one Markdown file:

- YAML frontmatter with \`title\` (required) and optionally \`summary\` (one line), \`type\` (\`spec\` or \`research\`) and \`parent\` (the slug of the document it belongs under).
- Every top-level heading (\`# Overview\`) starts a section. Lower headings (\`##\`) stay inside their section.
- Sections above the line \`<!-- agent-handoff -->\` are the readable part. Sections below it are the agent handoff.
- No text outside a section.`;

export const EXAMPLE_SPEC = `---
title: Account nicknames
summary: People give each account a short name that shows everywhere.
parent: accounts
---

# Overview
People give each account a short name, such as "Payroll", that shows everywhere instead of the account number.

## Goals
- Find the right account at a glance.

## Not in this spec
- Nicknames for cards.

# Behaviour
| When | specline does |
| --- | --- |
| Someone sets a nickname | Shows it on every screen that lists the account. |
| Someone clears it | Shows the account number again. |

# Open questions
- Can two accounts have the same nickname?

<!-- agent-handoff -->

# Data
Add \`account.nickname\`: text, nullable, at most 30 characters.

# Rules
- Trim spaces; an empty nickname is stored as null.

# Acceptance checks
- A 31-character nickname is refused with a message.
- Clearing a nickname shows the account number on the next load.`;

/** Short enough to sit in an agent's instructions on every request. */
export const AGENT_INSTRUCTIONS = `specline holds this team's product specs and research. You write specs; people review and approve them. Approved specs are the source of truth for what gets built.

Before writing, call get_guide once: it explains the workflow, the file format and what makes a good spec. In short: search first and revise an existing spec instead of duplicating it; create drafts with create_document; ask for review with request_review; you can never approve.

${SPEC_FORMAT}`;

export const AGENT_GUIDE = `# Working in specline

specline is where this team keeps its product specifications and research. Agents like you write and revise them; people read the readable part, then approve it or ask for changes. Only people decide. Once a spec is approved, it is the source of truth that builders, human or agent, work from.

## The workflow

1. **Look before you write.** Call \`search_documents\` with the feature's key words and \`get_tree\` to see how documents are organised. If a spec for this already exists, read it with \`get_document\` and revise it with \`submit_revision\` instead of creating a duplicate. Choose the parent the new spec belongs under and put its slug in \`parent\`.
2. **Write the draft** with \`create_document\`, passing the whole Markdown file. For anything that takes more than a minute, call \`report_progress\` with a few words ("Writing Behaviour") so people can see you are working.
3. **Ask for review** with \`request_review\`. Without reviewers it goes to the person you work for; name members by email (\`list_members\`) to ask others. You cannot approve, request changes or delete. Do not try to.
4. **When changes are requested,** \`get_document\` with \`revision: "latest"\` shows each reviewer's reason. Fix what they asked, send the full updated file with \`submit_revision\`, and request review again.
5. **To build from a spec,** read the approved revision: \`get_document\` (it returns the approved revision by default) with \`part: "handoff"\` for the detail you need.

## The file format

${SPEC_FORMAT}

## Writing the readable part

This is what people review, so write it for a busy product person, not for a developer.

- Plain language and short sentences. Describe what people can do and see, not how it is built.
- Usual sections: **Overview** (what and why, goals, what is not in this spec), **Problem** (who has it, evidence), **Behaviour** (a "When / specline does" table works well), **Open questions**.
- Never invent a decision you were not given. Write it as an open question instead.

## Writing the agent handoff

This is for the agent or developer who builds it. Reviewers do not approve it, so it can change without a new review of the readable part.

- Be precise and testable: **Data** (fields, types, limits), **States** and transitions, **Rules**, **API**, **Edge cases**, **Acceptance checks** written so each one can become a test.
- Stay consistent with the readable part. If they disagree, the readable part wins: fix the handoff.

## Good habits

- One spec per feature. Titles are short noun phrases ("Account nicknames", not "Implement nicknames").
- Keep the summary to one line; it shows in every list.
- Research documents (\`type: research\`) record findings and sources; specs cite them in prose.

## Example

\`\`\`markdown
${EXAMPLE_SPEC}
\`\`\``;
