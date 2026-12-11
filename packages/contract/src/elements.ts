/**
 * Every element a spec can contain: what it is, when to use it, and the Markdown that produces it.
 * The one list behind both the agent guide (`get_guide`) and the web app's components showcase, so the
 * two cannot drift. Examples use `/files/example-*` images, which the showcase swaps for sample pictures.
 */
export interface SpecElement {
  id: string;
  name: string;
  when: string;
  markdown: string;
}

const F = "```";

/** Table cells that are exactly one of these words are drawn as coloured labels. */
export const STATUS_WORDS = ["Open", "Decided", "Proposed", "New", "Changed", "Removed", "Separate", "Unchanged", "Allowed", "Denied", "Not found", "Rejected", "Dropped", "Conflict", "Kept", "Fails", "Nothing"] as const;

export const SPEC_ELEMENTS: ReadonlyArray<SpecElement> = [
  {
    id: "text",
    name: "Headings and text",
    when: "Structure a tab. Each `#` heading is a tab; inside it use `##` and `###`. The first paragraph after a `##` heading is its lead and is shown larger, so make it the one sentence that matters. A tab with three or more `##` headings gets a row of jump links at the top.",
    markdown: `## Who can rename an account

Anyone with **Manage accounts** can rename an account. The new name shows everywhere the account appears.

Names are 1 to 40 characters. Use \`inline code\` for fields such as \`account.nickname\`.

### Limits

Emoji are allowed. Names are unique within a business.`,
  },
  {
    id: "cards",
    name: "Cards",
    when: "A set of outcomes, rules, capabilities or exclusions. Write a list in which every item starts with a bold lead and a colon; it is drawn as cards. A numbered list keeps its numbers. Prefer this to paragraphs.",
    markdown: `- **Granular roles:** a role holds the actions the business switches on.
- **Scoped approval:** approving payments is its own account-scoped permission.
- **One manager:** only the Admin manages the team, roles and access.

1. **Create a role:** the Admin picks the actions a role may perform.
2. **Assign with scope:** the role applies to selected accounts, or to all of them.
3. **Revoke:** removing an assignment stops access on the next request.`,
  },
  {
    id: "lists",
    name: "Lists",
    when: "Short facts with no lead, or steps people follow in order. Checklists track what is done.",
    markdown: `- Names are unique within a business.
- Renaming does not change the account number.

- [x] Rename on web
- [ ] Rename on mobile`,
  },
  {
    id: "compare",
    name: "Before and after",
    when: "What changes, today against proposed. A three-column table whose first heading is empty.",
    markdown: `| | Today | Proposed |
| --- | --- | --- |
| What a role allows | Every role gives full access. | A role holds the permissions the business switches on. |
| Roles per person | One. | Several, each with its own accounts. |`,
  },
  {
    id: "table",
    name: "Table",
    when: `Compare options, list fields or work through an example. A cell that is exactly one status word is drawn as a coloured label: ${STATUS_WORDS.join(", ")}. Wide tables scroll sideways.`,
    markdown: `| Alex wants to… | Operating | Payroll | Why |
| --- | --- | --- | --- |
| View the account | Allowed | Allowed | Both roles include viewing accounts. |
| Pay a bill | Allowed | Denied | Payments operator does not cover Payroll. |
| Rename the account | Denied | Denied | Neither role can rename accounts. |`,
  },
  {
    id: "decisions",
    name: "Questions and decisions",
    when: "Every question the spec has, with its answer once decided. A table with `#`, `Question`, `Decision` and `Status` columns is drawn as cards; Open ones are loud, are counted on the tab, and keep the spec from being ready to build. Optional columns: `Blocks` and `Until answered` for open questions, `Area` (groups the cards) and `Not chosen` for decisions. Number open rows Q1, Q2…, decided rows D1, D2…. A suggestion nobody confirmed stays Open and starts with \"Proposed:\".",
    markdown: `| # | Question | Decision | Blocks | Until answered | Status |
| --- | --- | --- | --- | --- | --- |
| Q1 | Are bills limited to selected accounts? | Undecided. A bill has no account until someone pays it. | Account filtering of bills. | Bills are business-wide. | Open |

| # | Area | Question | Decision | Not chosen | Status |
| --- | --- | --- | --- | --- | --- |
| D1 | Roles | Can a business make its own roles? | Yes. Admin is built in and cannot be changed. | | Decided |
| D2 | Roles | Do we keep role history? | No versions; changes go to the audit trail. | Role versions. | Decided |
| D3 | Admin | Who is the Admin? | Exactly one per business: the owner. | Several Admins. | Decided |`,
  },
  {
    id: "grouped-table",
    name: "Grouped table",
    when: "Requirements, columns of several tables, or any long list whose first column repeats (Area, Table). With 12 or more rows and 3 or more groups, it is drawn as one tab per group. Requirements use `Area`, `#`, `Requirement` and `Accepted when`, and each matches an acceptance test in the Instructions.",
    markdown: `| Area | # | Requirement | Accepted when |
| --- | --- | --- | --- |
| Access check | R1 | Each role is checked on its own accounts | Pay on Operating allows a payment from Operating and denies one from Payroll. |
| Access check | R2 | Each payment type is separate | ACH alone denies a wire. |
| Access check | R3 | "All accounts" includes later accounts | An \`all\` assignment covers an account opened later. |
| Access check | R4 | Approving is scoped | Approve on Operating does not allow approving on Payroll. |
| Team and roles | R5 | Only the Admin manages | A non-Admin cannot invite or edit roles. |
| Team and roles | R6 | A role in use cannot be deleted | Deleting an assigned role is rejected. |
| Team and roles | R7 | A member always holds a role | Saving a member with no roles is rejected. |
| Team and roles | R8 | Every change is audited | Each change writes an audit event. |
| Migration | R9 | The owner becomes the Admin | The first member becomes Admin on all accounts. |
| Migration | R10 | Every business gets starting roles | Each business gets the three starting roles. |
| Migration | R11 | Old custom roles grant nothing | An existing custom role has no permissions. |
| Migration | R12 | Extra Admins stop the migration | The migration fails on extra Admins. |`,
  },
  {
    id: "callouts",
    name: "Callouts",
    when: "One thing the reader must not miss, such as a boundary with another feature. Use sparingly: a tab with three callouts has none. NOTE and TIP are calm; IMPORTANT, WARNING and CAUTION are loud.",
    markdown: `> [!NOTE]
> **Boundary:** this feature supplies permissions. The approvals workstream owns approval rules.

> [!WARNING]
> Changing a name does not update exports already sent.`,
  },
  {
    id: "screenshots",
    name: "Screenshots",
    when: "Show a real screen. Call `upload_asset` with the file name and alt text, run the `curl` command it returns within 15 minutes, and paste the Markdown it prints. Embed it with a caption in the title: `Proposed · Screen name · desktop`. Images on consecutive lines of one paragraph are shown side by side (desktop next to mobile). Never upload diagrams or invented mockups.",
    markdown: `![Team page listing people with their roles](/files/example-desktop "Proposed · Team members · desktop")
![Mobile team list](/files/example-mobile "Proposed · Team members · mobile")`,
  },
  {
    id: "use-case",
    name: "Use case screens",
    when: "Every screenshot under one `##` heading becomes one viewer, a tab per screen, with arrows to step through. Put extra states in disclosures under the same heading; their summary names the tab. Start a use case with a line saying what changes and where.",
    markdown: `## Choose what a role can do

Changed · \`/business/users/roles/$roleId\`

- Sections with nothing switched on start closed.
- Saving shows what was added and removed.

![Role page with permission sections](/files/example-desktop "Proposed · Role permissions · desktop")
![Mobile role page](/files/example-mobile "Proposed · Role permissions · mobile")

<details>
<summary>Review before saving</summary>

![Dialog listing the added permission](/files/example-dialog "Proposed · Review dialog · desktop")

</details>`,
  },
  {
    id: "disclosure",
    name: "Disclosure",
    when: "Supporting detail most readers can skip: a long catalog, a payload, evidence. Drawn as a titled card. Leave blank lines around the Markdown inside.",
    markdown: `<details>
<summary>Every error the endpoint returns</summary>

| Code | When |
| --- | --- |
| 403 | The caller cannot manage accounts |
| 409 | Another account already has this name |

</details>`,
  },
  {
    id: "stepper",
    name: "Stepper",
    when: "A user flow with a screen or a decision at each step, walked one step at a time. Each `##` heading inside a `stepper` block is a step and can hold any element. Use four backticks around it when a step contains a code block or diagram. For a flow without screens, a steps diagram is enough.",
    markdown: `${F}\`stepper
## Open the account
The person starts on the accounts list and picks **Operating**.

## Rename it
They choose **Rename** and type a new name. The field checks the length as they type.

## Confirm
A toast says **Account renamed**, and the activity history records who changed it.
${F}\``,
  },
  {
    id: "steps-diagram",
    name: "Steps diagram",
    when: "A short process in a straight line, up to 7 steps, drawn as one row of cards. Declare it with `%% template: steps`. Number each step and start it with a verb: `1. Initiate: what happens`. Mark each step with `:::new`, `:::changed`, `:::separate` (owned elsewhere) or `:::unchanged`.",
    markdown: `${F}mermaid
%% template: steps
flowchart LR
  A["1. Initiate: exact permission on the funding account"]:::new
  B["2. Evaluate policy: owned by the approval workstream"]:::separate
  C["3. Approve: scoped Approve payments permission"]:::new
  D["4. Execute: the workflow triggers execution"]:::unchanged
  A --> B --> C --> D
${F}`,
  },
  {
    id: "concept-diagram",
    name: "Concept diagram",
    when: "How the ideas of a feature relate, for the Summary. A flowchart with `%% labels: always`, so every arrow keeps its label. Title each box with the concept and put a short explanation after a middle dot.",
    markdown: `${F}mermaid
%% labels: always
flowchart LR
  P["Person · a team member"]:::unchanged
  A["Assignment · a role plus its accounts"]:::changed
  R["Role · reusable, per business"]:::changed
  K["Permissions · granular actions"]:::new
  P -->|"holds one or more"| A
  A -->|"points at one"| R
  R -->|"switches on"| K
${F}`,
  },
  {
    id: "system-diagram",
    name: "System diagram",
    when: "Architecture: apps and areas as `subgraph` groups, components as boxes, arrows labelled with what is passed. Title a box with the component's name and put its path after a middle dot. A cylinder `[(\"…\")]` is a store. Dotted arrows `-.->` are proposed or asynchronous. Readers hover a box to follow its calls.",
    markdown: `${F}mermaid
%% template: system
flowchart LR
  subgraph web["Web app"]
    UI["Account page · pages/account"]:::changed
  end
  subgraph api["API"]
    SVC["Accounts service · modules/accounts"]:::changed
    LOG["Activity log · modules/activity"]:::unchanged
  end
  DB[("accounts table")]:::changed
  EXP["Accounting export"]:::separate
  UI -->|"PATCH nickname"| SVC
  SVC -->|"update row"| DB
  SVC -->|"account.renamed"| LOG
  SVC -.->|"nightly sync"| EXP
${F}`,
  },
  {
    id: "sequence-diagram",
    name: "Sequence diagram",
    when: "A flow over time. Start with `autonumber`. Group participants by owner in boxes whose label starts with New, Changed, Separate or Unchanged (`box New in this feature` … `end`). Use `alt` / `else`, `opt` and `loop` for branches, and `Note over` for rules. Readers hover a participant to follow its messages.",
    markdown: `${F}mermaid
sequenceDiagram
  autonumber
  actor U as Team member
  box Changed by this feature
    participant W as Web app
    participant S as Accounts service
  end
  box Unchanged
    participant L as Activity log
  end
  U->>W: Types a new name
  W->>S: PATCH /accounts/acc_123
  alt name is taken
    S-->>W: 409 Conflict
  else name is free
    S->>L: account.renamed
    S-->>W: 200 OK
  end
  Note over W: Shows "Account renamed"
${F}`,
  },
  {
    id: "data-diagram",
    name: "Data diagram",
    when: "Tables and how they reference each other, with real table and column names. Colour each table by its change with `class <table> new`, `changed` or `unchanged`; a comment after a column says what changes. Put the full column list in a grouped table under it.",
    markdown: `${F}mermaid
erDiagram
  business ||--o{ account : owns
  account ||--o{ account_name_change : records
  business {
    uuid id PK
    text legal_name
  }
  account {
    uuid id PK
    uuid business_id FK
    text nickname "new"
  }
  account_name_change {
    uuid id PK
    uuid account_id FK
    text old_name
  }
  class account changed
  class account_name_change new
  class business unchanged
${F}`,
  },
  {
    id: "state-diagram",
    name: "State diagram",
    when: "Statuses and the transitions between them. Give a state a readable name with `state \"In review\" as Review`, and a detail after a middle dot. Label every transition with the action or event that causes it. `[*]` is the start and the end; a `state Name { … }` block groups states; `state check <<choice>>` is a decision and `<<fork>>` / `<<join>>` split and merge, each declared before its first arrow. Mark states with `:::new`, `:::changed`, `:::separate` or `:::unchanged`; inside a `state Name { … }` block, mark them with a `class Id new` line instead. Marks go on states, not on the groups. Readers hover a state to follow its transitions.",
    markdown: `${F}mermaid
stateDiagram-v2
  state "Renaming · nickname in edit" as Renaming
  [*] --> Active
  Active --> Renaming:::new: Rename
  Renaming --> Active: Save
  Active --> Closed:::unchanged: Close account
  Closed --> [*]
${F}`,
  },
  {
    id: "other-diagrams",
    name: "Other diagrams",
    when: "Any other Mermaid diagram, such as a rollout timeline, drawn by Mermaid itself. Prefer a template above when one fits.",
    markdown: `${F}mermaid
gantt
  dateFormat YYYY-MM-DD
  section Rollout
  Internal accounts :a1, 2026-03-02, 7d
  All businesses    :after a1, 14d
${F}`,
  },
  {
    id: "code",
    name: "Code",
    when: "Exact payloads, commands or snippets. Name the language.",
    markdown: `${F}json
{ "id": "acc_123", "nickname": "Operating" }
${F}`,
  },
  {
    id: "links",
    name: "Links",
    when: "Point to another spec, a ticket or an outside page. Outside links open in a new tab.",
    markdown: "See [Transfer approvals](/specs/transfer-approvals) and the [Markdown guide](https://commonmark.org/help/).",
  },
];

/** The element list as Markdown, for the agent guide. */
export const ELEMENTS_GUIDE = SPEC_ELEMENTS.map((e) => `### ${e.name}\n\n${e.when}\n\n\`\`\`\`\`markdown\n${e.markdown}\n\`\`\`\`\``).join("\n\n");
