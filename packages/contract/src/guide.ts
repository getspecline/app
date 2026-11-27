import { DIAGRAM_TEMPLATES } from "./diagrams.ts";

/**
 * What agents are told about specline. The MCP server sends the short version as its instructions and
 * returns the full guide from `get_guide`; the web app's Agents page shows the same text to people.
 */

export const SPEC_FORMAT = `A spec is one Markdown file in up to three parts:

- YAML frontmatter with \`title\` (required) and optionally \`summary\` (one line), \`type\` (\`spec\` or \`research\`) and \`parent\` (the slug of the document it belongs under).
- **Design** comes first: what it does and why, for anyone on the team. People review it.
- **Implementation** starts after the line \`<!-- implementation -->\`: how it will be built, for engineers. People review it too.
- **Instructions** start after the line \`<!-- instructions -->\`: one Markdown document that is the input for the agent that builds it, with everything it needs that a reviewer does not. It is not split into tabs and nobody approves it.
- In Design and Implementation, every top-level heading (\`# Overview\`) starts a section, shown as a tab. Lower headings (\`##\`) stay inside their section. In Instructions, headings are just structure inside the one document. A part with no content is simply not shown.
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

# Questions
| # | Question | Decision | Status |
| --- | --- | --- | --- |
| Q1 | Can two accounts have the same nickname? | Proposed: yes, nicknames are only labels. | Open |
| D1 | Who can set a nickname? | Anyone who can see the account. | Decided |

<!-- implementation -->

# Architecture
\`\`\`mermaid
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
- A 31-character nickname is refused with a message.
- Clearing a nickname shows the account number on the next load.`;

/** What specline renders beyond plain Markdown. Shared by the guide and by people writing specs by hand. */
export const RICH_CONTENT = `## What a spec can contain

specline renders GitHub-flavoured Markdown plus the following. Use them instead of long prose: a diagram or a table is easier to review than a paragraph.

**Diagrams.** Every diagram is a \`mermaid\` code block: a definition in the spec that specline draws, never an uploaded picture. specline lays out flowcharts and data models with ELK; start those definitions with a config block (\`---\`, \`config:\`, \`  layout: elk\`, \`---\`) so they look the same wherever they are drawn. Never write colours yourself: use the classes and box labels below. Use:
- \`flowchart LR\` for a short process (the steps template) or for architecture and request paths (the system template), with \`subgraph\` for each app or area. Mark every box with one of the built-in classes: \`:::new\` (this spec adds it), \`:::changed\` (this spec changes it), \`:::separate\` (owned by another feature or not built yet) or \`:::unchanged\`. Label arrows with what is passed (\`A -->|"pays bill"| B\`). Quote labels that contain spaces or punctuation.
- \`sequenceDiagram\` for flows over time. Start with \`autonumber\` so reviewers can refer to a step. Group participants by owner in boxes whose label starts with the same words: \`box New in this feature\`, \`box Changed by this feature\`, \`box Separate: <other feature>\` or \`box Unchanged\`, each closed with \`end\`; specline colours them. Use \`alt\`, \`opt\` and \`else\` frames for branches, and \`Note over\` for rules.
- \`erDiagram\` for tables and how they relate. Colour each table by its change with lines such as \`class accounts_link new\`, \`class accounts changed\` and \`class users unchanged\` (several tables separated by commas). Put the change per column (New, Changed, Removed) in a table under it.
- \`stateDiagram-v2\` for statuses and transitions.

**Screenshots.** Upload them with \`upload_asset\` (PNG, JPEG, WebP or GIF), then embed them as \`![What it shows](/files/<id> "Caption: screen, state, desktop or mobile, existing or proposed")\`. The title becomes the caption, and people can open the full size. Put a desktop and a mobile capture of the same screen on consecutive lines of one paragraph: they are shown side by side.

**Questions and decisions.** A table with the columns \`#\`, \`Question\`, \`Decision\` and \`Status\`. Status is \`Open\` or \`Decided\`. Open rows come first and are numbered Q1, Q2…; decided rows D1, D2…. The tab that holds the table shows how many rows are still Open.

**Statuses in tables.** A cell that is exactly \`Open\`, \`Decided\`, \`Proposed\`, \`New\`, \`Changed\`, \`Removed\`, \`Separate\` or \`Unchanged\` is shown as a coloured label.

**Callouts.** \`> [!NOTE]\`, \`> [!TIP]\`, \`> [!IMPORTANT]\`, \`> [!WARNING]\` or \`> [!CAUTION]\` on the first line of a quote.

**Supporting detail.** Long catalogs, request examples and evidence go in a disclosure, with blank lines around the Markdown inside:

\`\`\`html
<details>
<summary>Request example: create a customer</summary>

(Markdown or a code block here)

</details>
\`\`\`

**Stepper.** A walkthrough the reader moves through one step at a time. Write a \`stepper\` code block; each \`## \` heading inside it starts a step, and a step holds any spec Markdown, including screenshots, tables and diagrams. Use four backticks around the block when a step contains a code block or diagram. Use it for a user flow that has a screen or a decision at each step; for a flow without screens, a steps diagram is enough.

**Code.** Fenced code blocks with a language (\`xml\`, \`json\`, \`ts\`, \`sql\`).

**Links to other documents.** \`[Transfer approvals](/specs/transfer-approvals)\`.

Do not use custom HTML, CSS, inline SVG or brand colours: specline styles every document the same way. Wide tables scroll sideways, so keep their columns.`;

/** The diagram templates and their naming rules, written out from the shared template config. */
export const DIAGRAM_GUIDE = `## Diagram templates

Every diagram is drawn with a template that fixes its layout and box sizes, so names decide whether it is readable. Pick the template on the first line of the definition with \`%% template: steps\` or \`%% template: system\`; sequence diagrams and data models choose theirs. specline checks the names when you save and tells you which to shorten.

${Object.entries(DIAGRAM_TEMPLATES)
  .map(
    ([name, t]) =>
      `- **${name}**: ${t.purpose} Titles up to ${t.title.chars} characters and ${t.title.words} word${t.title.words === 1 ? "" : "s"}${t.detail.chars ? `, details up to ${t.detail.chars}` : ""}, arrow labels up to ${t.arrow.chars}, at most ${t.maxBoxes} boxes. ${t.naming}`,
  )
  .join("\n")}

Name the same thing the same way in every diagram and in the text. Prefer the name people use in the product or the code to a description of it.`;

/** The structure every feature spec follows. */
export const FEATURE_SPEC_TEMPLATE = `## A feature spec

Use these sections, in this order. Each top-level heading is one tab. Leave a tab out only when it has nothing to say.

**Design** (reviewed):

1. **Overview.** What the feature does, who it serves, current versus proposed behaviour, a few high-level goals, one concrete example, and what is not in this spec.
2. **Behaviour.** Every behaviour as trigger → outcome, best as a "When / specline does" table: the main journey, alternatives, empty and restricted states, cancellation, failures and meaningful concurrency. Add a "Who can do what" table when roles differ. These double as acceptance criteria.
3. **Screens.** Screenshots of the real app next to a short description of each interaction: entry point, action, result, errors. Desktop and mobile side by side. Label each capture existing or proposed. If a screen does not exist yet, say so and draw the flow instead of inventing a mockup.
4. **Questions.** One questions-and-decisions table. A suggestion nobody has confirmed stays Open and starts with "Proposed:". Never record your own recommendation as Decided.

**Implementation** (reviewed), after \`<!-- implementation -->\`:

1. **Architecture.** One flowchart of the whole system the feature lives in: the web app, the API, the check or service this feature adds, its tables, the modules that call it, and any other feature it talks to. It shows which part calls which, and marks what this feature owns (\`:::new\`), changes (\`:::changed\`) and leaves to another feature (\`:::separate\`).
2. **Flows.** A sequence diagram for each main flow, each under its own heading with one sentence of context. Include at least one where the request is refused, and every flow that crosses into another feature.
3. **Data.** An \`erDiagram\` of every table the feature touches, then a table of columns with New, Changed or Removed. Say plainly when nothing is removed. This is a proposal, not a migration.
4. **Changes.** A "What changes where" table (area, real repository path, what changes, New or Changed), then the delivery order as a numbered list naming the open question that blocks a step.

**Instructions** (not reviewed), after \`<!-- instructions -->\`: one long Markdown document written as the prompt for the agent that will build the feature, not for people. Use headings inside it for: Read first; What exists today (real paths); Rules (citing D-numbers); Catalogs and seed data in full; Data changes and migration; Backend work; API contract; Frontend work; Delivery order; Acceptance checks (numbered, one behaviour each); Verification commands; Open questions and what each blocks. Regenerate them from the Design and Implementation parts after every change, and never put a rule in them that the Questions table does not support.

Whenever something has more than two parts or steps, draw it. Reviewers asked for fewer paragraphs and more diagrams.`;

/** The structure a research document follows. */
export const RESEARCH_TEMPLATE = `## A research document

Set \`type: research\`. Research is a Design part only: no Implementation or Instructions unless someone will build directly from it.

1. **Summary** first: what was found, what it means for the product, and what is still unknown.
2. One tab per topic. Lead each with its conclusion, then the evidence: comparison tables, diagrams of how systems connect, step lists for processes, timing tables.
3. Per vendor or option, keep the same sub-headings so readers can compare across tabs.
4. Request and response examples go in disclosures with code blocks.
5. **Questions** still to answer, as a questions-and-decisions table.
6. **Sources**: direct links with the date checked, and what each one supports.
7. **Glossary** when the reader meets terms they may not know: a two-column table.`;

/** Short enough to sit in an agent's instructions on every request. */
export const AGENT_INSTRUCTIONS = `specline holds this team's product specs and research. You write specs; people review and approve them. Approved specs are the source of truth for what gets built.

Before writing, call get_guide once: it explains the workflow, the file format, the structure of feature specs and research, and the diagrams, screenshots and tables specline renders. In short: search first and revise an existing spec instead of duplicating it; create drafts with create_document; ask for review with request_review; you can never approve.

${SPEC_FORMAT}`;

export const AGENT_GUIDE = `# Working in specline

specline is where this team keeps its product specifications and research. Agents like you write and revise them; people read the Design and Implementation parts, then approve them or ask for changes. Only people decide. Once a spec is approved, it is the source of truth that builders, human or agent, work from.

## The workflow

1. **Look before you write.** Call \`search_documents\` with the feature's key words and \`get_tree\` to see how documents are organised. If a spec for this already exists, read it with \`get_document\` and revise it with \`submit_revision\` instead of creating a duplicate. Choose the parent the new spec belongs under and put its slug in \`parent\`.
2. **Write the draft** with \`create_document\`, passing the whole Markdown file. For anything that takes more than a minute, call \`report_progress\` with a few words ("Writing Behaviour") so people can see you are working.
3. **Ask for review** with \`request_review\`. Without reviewers it goes to the person you work for; name members by email (\`list_members\`) to ask others. You cannot approve, request changes or delete. Do not try to.
4. **When changes are requested,** \`get_document\` with \`revision: "latest"\` shows each reviewer's reason. Fix what they asked, send the full updated file with \`submit_revision\`, and request review again.
5. **To build from a spec,** read the approved revision: \`get_document\` (it returns the approved revision by default) with \`part: "instructions"\` for the detail you need, and \`part: "implementation"\` for the agreed design.

## The file format

${SPEC_FORMAT}

## Writing the Design part

This is what the whole team reviews, so write it for a busy product person.

- Plain language and short sentences. Describe what people can do and see, not how it is built.
- Never invent a decision you were not given. Put it in Questions as an Open row instead.

## Writing the Implementation part

This is what engineers review: the shape of the change, not every detail.

- Diagrams first: the architecture, each main flow, the data model. Keep the prose to what the diagrams cannot say.
- Use real names and paths you have read. Everything here is a proposal; say so where it matters.

## Writing the Instructions

These are for the agent or developer who builds it. Reviewers do not approve them, so they can change without a new review.

- Be precise and testable: fields, types and limits; states and transitions; rules; API; edge cases; acceptance checks written so each one can become a test.
- Stay consistent with the reviewed parts. If they disagree, the reviewed parts win: fix the Instructions.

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
