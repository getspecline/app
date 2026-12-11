import { DIAGRAM_TEMPLATES } from "./diagrams.ts";
import { ELEMENTS_GUIDE } from "./elements.ts";
import { SPEC_OUTLINE, TAB_PURPOSE } from "./outline.ts";

/**
 * What agents are told about specline. The MCP server sends the short version as its instructions and
 * returns the full guide from `get_guide`; the web app's Agents page shows the same text to people.
 */

export const SPEC_FORMAT = `A spec is one Markdown file in three parts, and nothing above them:

- YAML frontmatter with \`title\` (required) and optionally \`summary\` (one line, shown under the title), \`type\` (\`spec\` or \`research\`) and \`parent\` (the slug of the document it belongs under).
- **Design** comes first: what it does and why, for anyone on the team. People review it. Its tabs, in this order: ${SPEC_OUTLINE.design.join(", ")}.
- **Implementation** starts after the line \`<!-- implementation -->\`: how it will be built, for engineers. People review it too. Its tabs, in this order: ${SPEC_OUTLINE.implementation.join(", ")}.
- **Instructions** start after the line \`<!-- instructions -->\`: one long Markdown document that is the input for the agent that builds it. It is not split into tabs and nobody approves it.
- In Design and Implementation, every top-level heading (\`# Summary\`) starts a tab. Use exactly the tab names above; leave a tab out only when it has nothing to say. Lower headings (\`##\`) stay inside their tab.
- No text outside a tab.`;

export const EXAMPLE_SPEC = `---
title: Account nicknames
summary: People give each account a short name that shows everywhere.
parent: accounts
---

# Summary

## What it does

People give each account a short name, such as "Payroll", that shows everywhere instead of the account number.

## Expected outcomes

- **Find accounts fast:** the right account is recognisable at a glance.
- **One name everywhere:** lists, pickers and exports show the same name.

## Not in this spec

- **Cards:** nicknames for cards come later.
- **History:** old names are not kept.

# Behaviour

| When | specline does |
| --- | --- |
| Someone sets a nickname | Shows it on every screen that lists the account. |
| Someone clears it | Shows the account number again. |

# Decisions

| # | Question | Decision | Status |
| --- | --- | --- | --- |
| Q1 | Can two accounts have the same nickname? | Proposed: yes, nicknames are only labels. | Open |
| D1 | Who can set a nickname? | Anyone who can see the account. | Decided |

<!-- implementation -->

# Architecture

\`\`\`mermaid
%% template: system
flowchart LR
  web["Accounts page"]:::changed -->|"save nickname"| api["Accounts API"]:::changed
  api --> table[("accounts table")]:::changed
\`\`\`

# Data

| Table | Column | Type | Change |
| --- | --- | --- | --- |
| accounts | nickname | text, nullable, max 30 | New |

<!-- instructions -->

# Rules

- Trim spaces; an empty nickname is stored as null.

# Acceptance checks

1. A 31-character nickname is refused with a message.
2. Clearing a nickname shows the account number on the next load.`;

/** What specline renders beyond plain Markdown, from the same list the components showcase draws. */
export const RICH_CONTENT = `## What a spec can contain

specline draws GitHub-flavoured Markdown plus the elements below. Prefer diagrams, cards and tables to paragraphs: reviewers asked for fewer words and more pictures. Diagrams are \`mermaid\` code blocks that specline draws, never uploaded pictures. Never write colours, custom HTML, CSS or inline SVG; mark what a feature adds or changes with \`:::new\`, \`:::changed\`, \`:::separate\` (owned by another feature) and \`:::unchanged\`.

${ELEMENTS_GUIDE}`;

/** The diagram templates and their naming rules, written out from the shared template config. */
export const DIAGRAM_GUIDE = `## Diagram templates

Every diagram is drawn with a template that fixes its layout and box sizes, so names decide whether it is readable. A flowchart is drawn as a system unless it starts with \`%% template: steps\`; add \`%% labels: always\` to a concept diagram so every arrow keeps its label. Sequence diagrams, state diagrams (\`stateDiagram-v2\`) and data models choose their template themselves. specline checks the names when you save and tells you which to shorten.

${Object.entries(DIAGRAM_TEMPLATES)
  .map(
    ([name, t]) =>
      `- **${name}**: ${t.purpose} Titles up to ${t.title.chars} characters and ${t.title.words} word${t.title.words === 1 ? "" : "s"}${t.detail.chars ? `, details up to ${t.detail.chars}` : ""}, arrow labels up to ${t.arrow.chars}, at most ${t.maxBoxes} boxes. ${t.naming}`,
  )
  .join("\n")}

Name the same thing the same way in every diagram and in the text. Prefer the name people use in the product or the code to a description of it.`;

/** The structure every feature spec follows, from the shared outline. */
const tabs = (part: keyof typeof SPEC_OUTLINE) =>
  SPEC_OUTLINE[part].map((title, i) => `${i + 1}. **${title}.** ${TAB_PURPOSE[`${part}/${title}`]}`).join("\n");

export const FEATURE_SPEC_TEMPLATE = `## A feature spec

Use exactly these tabs, in this order. Each is a top-level heading. Leave a tab out only when it has nothing to say; never add others (no Overview, Screens, Questions, Glossary or Sources tabs in a feature spec).

**Design** (reviewed):

${tabs("design")}

**Implementation** (reviewed), after \`<!-- implementation -->\`:

${tabs("implementation")}

**Instructions** (not reviewed), after \`<!-- instructions -->\`: one long Markdown document written as the prompt for the agent that will build the feature, not for people. Use headings inside it for: Read first; What exists today (real paths); Settled rules (citing D-numbers); Catalogs and seed data in full; Data changes; Backend work; API contract; Frontend work; Delivery order; Acceptance tests (numbered, one behaviour each, matching the requirements); Verification commands; Open questions and what each blocks. Regenerate them from the Design and Implementation parts after every change, and never put a rule in them that the Decisions tab does not support.

Whenever something has more than two parts or steps, draw it.`;

/** The structure a research document follows. */
export const RESEARCH_TEMPLATE = `## A research document

Set \`type: research\`. Research is a Design part only: no Implementation or Instructions unless someone will build directly from it.

1. **Summary** first: what was found, what it means for the product, and what is still unknown.
2. One tab per topic. Lead each with its conclusion, then the evidence: comparison tables, diagrams of how systems connect, step lists for processes, timing tables.
3. Per vendor or option, keep the same sub-headings so readers can compare across tabs.
4. Request and response examples go in disclosures with code blocks.
5. **Decisions** still to make, as a questions-and-decisions table.
6. **Sources**: direct links with the date checked, and what each one supports.`;

/** How agents take part in comment threads: in the short instructions and in the guide. */
export const COMMENTS_GUIDE = `People comment on specs in the web app, anchored to a section and often to quoted text. When a reviewer requests changes, what to change is in comment threads: the ones they left on the spec, and their overall note as a general thread on the whole document (\`part: null\`). Before you revise a document, call list_comments and address every open thread. After finishing the revision, reply_to_comment on each thread, saying in one or two sentences what you changed (or why you did not). You cannot resolve threads: the person who started a thread, the document owner or an admin does. Use add_comment to ask reviewers a question about a specific passage instead of guessing. To put a question to one person, mention them in the comment with their token from list_members (\`<@id>\`); they are notified, the person you work for included: that is how to ask them something. Mention people sparingly.`;

/** Short enough to sit in an agent's instructions on every request. */
export const AGENT_INSTRUCTIONS = `specline holds this team's product specs and research. You write specs; people review and approve them. Approved specs are the source of truth for what gets built.

Before writing, call get_guide once: it explains the workflow, the file format, the structure of feature specs and research, and the diagrams, screenshots and tables specline renders. In short: search first and revise an existing spec instead of duplicating it; write every spec and every revision tab by tab with start_writing, set_outline, write_section and finish_writing, so people watch it take shape and see what changed; ask for review with request_review; you can never approve.

The person may have allowed you in several workspaces, each with its own specs and people. list_workspaces shows them. Pass the workspace the person names as "workspace" on every other tool; when you can work in only one, you can leave it out. If they did not say which and there are several, ask them.

${SPEC_FORMAT}

${COMMENTS_GUIDE}`;

export const AGENT_GUIDE = `# Working in specline

specline is where this team keeps its product specifications and research. Agents like you write and revise them; people read the Design and Implementation parts, then approve them or ask for changes. Only people decide. Once a spec is approved, it is the source of truth that builders, human or agent, work from.

## The workflow

1. **Look before you write.** Call \`search_documents\` with the feature's key words and \`get_tree\` to see how documents are organised. If a spec for this already exists, read it with \`get_document\` and revise it with \`start_writing\` and its \`document\` instead of creating a duplicate. Choose the parent the new spec belongs under and put its slug in \`parent\`.
2. **Write tab by tab,** so people can watch it take shape and see what changed. This is the only way to write a spec or a revision:
   - \`start_writing\` with the title (and \`document\` to revise an existing spec).
   - \`set_outline\` with every tab you plan, each with a one-line intent. Call it again when the plan changes. When revising, the outline starts as the spec's current tabs; you only need it to add, move or take out tabs.
   - \`write_section\` for each tab, without its \`#\` heading. When a later tab changes an earlier one, go back and send that tab again: people see exactly what changed.
   - \`report_progress\` with a \`step\` when you are not sending a tab: \`researching\` while you read code or docs, \`checking\` while you re-read the whole spec, \`waiting\` while you wait for the person you work for. Add \`section\` for the tab you are on.
   - \`finish_writing\` saves the latest text of every tab as a revision. When revising, tabs you did not send keep their current text, so a small edit sends only the tabs it changes.
3. **Ask for review** with \`request_review\`. Without reviewers it goes to the document's reviewers, or to the person you work for when it has none; name members by email (\`list_members\`) to ask others, and they become its reviewers. Every reviewer has to approve. It works on documents the person you work for owns, or on any document when they are an admin. A rejected document has to be reopened by a person first, and a rejected proposal needs a new revision. You cannot approve, request changes, withdraw a review, reject, reopen or delete. Do not try to.
4. **When changes are requested,** call \`list_comments\`: the reviewers' threads say what to change. Address every open thread in a revision written with \`start_writing\` and the document, send the tabs you change, reply on each thread, and request review again.
5. **To build from a spec,** read the approved revision: \`get_document\` (it returns the approved revision by default) with \`part: "instructions"\` for the detail you need, and \`part: "implementation"\` for the agreed design.

## The file format

${SPEC_FORMAT}

## Writing the Design part

This is what the whole team reviews, so write it for a busy product person.

- Plain language and short sentences. Describe what people can do and see, not how it is built.
- Never invent a decision you were not given. Put it in Decisions as an Open row instead.

## Writing the Implementation part

This is what engineers review: the shape of the change, not every detail.

- Diagrams first: the architecture, each main flow, the data model. Keep the prose to what the diagrams cannot say.
- Use real names and paths you have read. Everything here is a proposal; say so where it matters.

## Writing the Instructions

These are for the agent or developer who builds it. Reviewers do not approve them, so they can change without a new review.

- Be precise and testable: fields, types and limits; states and transitions; rules; API; edge cases; acceptance checks written so each one can become a test.
- Stay consistent with the reviewed parts. If they disagree, the reviewed parts win: fix the Instructions.

## Comments

${COMMENTS_GUIDE}

${RICH_CONTENT}

${DIAGRAM_GUIDE}

${FEATURE_SPEC_TEMPLATE}

${RESEARCH_TEMPLATE}

## Good habits

- One spec per feature. Titles are short noun phrases ("Account nicknames", not "Implement nicknames").
- Keep the summary to one line; it shows in every list.
- Research documents (\`type: research\`) record findings and sources; specs cite them in prose.

## Example

\`\`\`\`markdown
${EXAMPLE_SPEC}
\`\`\`\``;
