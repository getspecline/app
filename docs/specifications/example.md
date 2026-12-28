---
title: Account scope on role assignments
type: spec
summary: Owners choose whether a role covers accounts opened later.
---

# Summary

## Choose accounts

When assigning a role, the owner selects all accounts or picks individual bank and linked accounts. The role determines what the person can do.

## Open another account

| Selection | Does the new account belong to the assignment? |
| --- | --- |
| All accounts | Yes, automatically. |
| Specific accounts | Only after the owner adds it. |

## Remove the last selection

Saving an empty selection fails. The previous assignment stays in effect.

## How access is saved

**Example proposal.** The team service checks that the editor can assign roles and that all selected accounts belong to the business. It saves the scope and selected accounts together. A failed check leaves the previous assignment intact.

```mermaid
sequenceDiagram
  autonumber
  actor Owner
  participant Team as Team service
  participant DB as Database
  Owner->>Team: Save selected accounts
  Team->>DB: Check ownership and access
  alt Selection is valid
    Team->>DB: Replace scope and selections together
    Team-->>Owner: Saved
  else Account is outside this business
    Team-->>Owner: Refused, no changes
  end
```

One assignment can cover all accounts or a fixed set. The example assumes existing assignments cover all accounts. Table and field names below are illustrative.

```mermaid
erDiagram
  role_assignments ||--o{ assignment_accounts : selects
  accounts ||--o{ assignment_accounts : included
  role_assignments {
    text id PK
    text scope "new"
  }
  assignment_accounts {
    text assignment_id FK
    text account_id FK
  }
  accounts {
    text id PK
  }
  class role_assignments changed
  class assignment_accounts new
  class accounts unchanged
```

Add the scope field and selection table first. Backfill existing assignments with `all` and enforce one row per assignment and account pair. Enable editing only after every access check understands the new scope. If rollout stops, disable editing and keep enforcing saved restrictions.
