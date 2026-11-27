=== Headings and text | Structure a section. Each top-level `#` heading in the spec file is a section with its own tab; inside a section use `##` and `###`.
## Who can rename an account

Any team member with **Manage accounts** can rename an account. The new name shows *everywhere* the account appears, including exports. Use `inline code` for field and table names such as `account.nickname`.

### Limits

Names are 1 to 40 characters. Emoji are allowed.

=== Lists | Steps people follow in order (numbered) or a set of facts in no order (bullets). Checklists track what is done.
1. Open the account.
2. Choose **Rename**.
3. Type the new name and save.

- Names are unique within a business.
- Renaming does not change the account number.
  - Statements keep the old name until the next cycle.

- [x] Rename on web
- [ ] Rename on mobile

=== Links | Point to another spec, a ticket or an outside page. Outside links open in a new tab.
See the [Accounts spec](/specs) and the [Markdown guide](https://commonmark.org/help/).

=== Callouts | One thing the reader must not miss. Use sparingly: a section with three callouts has none.
> [!NOTE]
> Renaming is logged in the activity history.

> [!TIP]
> Short names fit on cards without being cut off.

> [!IMPORTANT]
> The name is shown to people outside the business on payment receipts.

> [!WARNING]
> Changing a name does not update scheduled exports already sent.

> [!CAUTION]
> Never reuse a closed account's name for a new account.

=== Tables | Compare options or list fields. A cell that holds only a status word becomes a coloured label.
| Field | Type | Status |
|---|---|---|
| `nickname` | text, 1–40 chars | New |
| `display_name` | text | Changed |
| `legal_name` | text | Unchanged |
| `alias` | text | Removed |

=== Questions and decisions | Every question the spec still has, with its answer once decided. Open rows are counted on the section's tab and keep the spec from being ready to build.
| # | Question | Decision | Status |
|---|---|---|---|
| Q1 | Do names sync to the accounting export? | | Open |
| Q2 | Should we limit renames per day? | Proposed: 10 per account. | Open |
| D1 | Can viewers see the old name? | Only in the activity history. | Decided |

=== Screenshots | Show a screen. Put several images in one paragraph to place them side by side; the alt text becomes the caption.
![Accounts list](/showcase/screen-1.svg) ![Rename account](/showcase/screen-2.svg) ![Saved](/showcase/screen-3.svg)

=== Stepper | Walk through a flow one step at a time. Each `##` heading inside the block is a step; a step holds any of the components on this page. Use four backticks around it when a step contains a code block or diagram.
````stepper
## Open the account
The reader starts on the accounts list and picks **Operating**.

![Accounts list](/showcase/screen-1.svg)

## Rename it
They choose **Rename** and type a new name. The field checks length as they type.

| Rule | Message |
|---|---|
| Empty | "Enter a name" |
| Over 40 characters | "Use 40 characters or fewer" |

## Save
The name is saved and shown everywhere at once.

```mermaid
flowchart LR
  A["Web app"] -->|"PATCH nickname"| B["Accounts service"]
  B -->|"account.renamed"| C["Activity log"]
```

## Confirm
A toast says **Account renamed**. The activity history records who changed it.

> [!NOTE]
> Undo is available for 10 seconds.
````

=== Code | Exact payloads, commands or snippets. Name the language so it is labelled.
```json
{ "id": "acc_123", "nickname": "Operating" }
```

```ts
await accounts.rename({ id: "acc_123", nickname: "Operating" });
```

=== Disclosure | Detail most readers can skip, such as a long payload or an edge case.
<details>
<summary>Every error the endpoint returns</summary>

| Code | When |
|---|---|
| 400 | The name is empty or too long |
| 403 | The caller cannot manage accounts |
| 409 | Another account already has this name |

</details>

=== Steps diagram | A short process in a straight line, up to 7 steps. Number each step and start it with a verb.
```mermaid
%% template: steps
flowchart LR
  A["1. Open: the account"]:::unchanged --> B["2. Rename: type a new name"]:::new --> C["3. Save: name shown everywhere"]:::changed --> D["4. Log: entry in activity"]:::separate
```

=== System diagram | Architecture: apps and areas as groups, components as boxes, arrows labelled with what is passed. Hover a box to highlight its connections.
```mermaid
---
config:
  layout: elk
---
flowchart LR
  subgraph Web["Web app"]
    UI["Account page · pages/account"]:::changed
  end
  subgraph API["API"]
    SVC["Accounts service · modules/accounts"]:::changed
    LOG["Activity log · modules/activity"]:::unchanged
  end
  DB[("accounts table")]:::changed
  EXP["Accounting export"]:::separate
  UI -->|"PATCH nickname"| SVC
  SVC -->|"update row"| DB
  SVC -->|"account.renamed"| LOG
  SVC -.->|"nightly sync"| EXP
```

=== Sequence diagram | A flow over time between participants, grouped by owner. Hover a participant to highlight its messages.
```mermaid
sequenceDiagram
  autonumber
  actor U as Team member
  box Changed Accounts
    participant W as Web app
    participant S as Accounts service
  end
  box Unchanged Platform
    participant L as Activity log
  end
  U->>W: Types a new name
  W->>S: PATCH /accounts/acc_123
  alt name is taken
    S-->>W: 409 Conflict
    W-->>U: Shows "Name already used"
  else name is free
    S->>L: account.renamed
    S-->>W: 200 OK
    W-->>U: Shows "Account renamed"
  end
```

=== Data diagram | Tables and how they reference each other, with real table and column names. Hover a table to highlight what it references.
```mermaid
erDiagram
  business ||--o{ account : owns
  account ||--o{ account_name_change : records
  team_member ||--o{ account_name_change : makes
  business {
    uuid id PK
    text legal_name
  }
  account {
    uuid id PK
    uuid business_id FK
    text nickname
  }
  account_name_change {
    uuid id PK
    uuid account_id FK
    uuid team_member_id FK
    text old_name
    text new_name
  }
  team_member {
    uuid id PK
    text email
  }
  class account changed
  class account_name_change new
  class business,team_member unchanged
```

=== Other diagrams | Any other Mermaid diagram, such as states, is drawn by Mermaid itself.
```mermaid
stateDiagram-v2
  [*] --> Active
  Active --> Renaming: Rename
  Renaming --> Active: Save
  Renaming --> Active: Cancel
  Active --> Closed: Close account
  Closed --> [*]
```
