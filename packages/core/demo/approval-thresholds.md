---
title: Approval thresholds
summary: Several approval rules by amount, account and payment type, including two-person approval for the largest payments.
parent: payment-approvals
---

# Summary

## What it does

A business replaces its single approval amount with a short list of rules. Each rule says from which amount, for which accounts and payment types, and how many people must approve. When several rules match a payment, the strictest one applies.

```mermaid
%% labels: always
flowchart LR
  Pol["Approval policy · one per business"]:::changed
  Rule["Rule · amount, accounts, types"]:::new
  Pay["Payment · amount and account"]:::unchanged
  Need["Approvals needed · one or two"]:::new
  Req["Approval request · collects decisions"]:::changed
  Pol -->|"holds up to ten"| Rule
  Pay -->|"matched against"| Rule
  Rule -->|"strictest sets"| Need
  Need -->|"must be met by"| Req
```

## Why

Design partners with more than 40 people told us one amount does not fit: a $12,000 supplier bill is routine, a $12,000 wire from Payroll is not.

| | Payment approvals today | Proposed |
| --- | --- | --- |
| Amounts | One amount for every payment. | Up to ten rules, each from its own amount. |
| Accounts | Every account alike. | A rule can cover all accounts or selected ones. |
| Payment types | Every type alike. | A rule can cover selected types, for example wires only. |
| Approvers needed | Always one. | One or two different people. |

## Expected outcomes

- **Strict where it matters:** large wires and payroll movements get two approvals without slowing routine bills.
- **Readable policy:** the whole policy fits on one screen as plain sentences.
- **Predictable outcome:** anyone can tell, before sending, how many approvals a payment will need.

## Not in this spec

- **Approver groups:** "one approval from Finance and one from Operations" is not supported.
- **Time windows:** rules do not change by time of day or weekday.
- **Delegation:** covering for an absent approver is in [Approver delegation](/specs/approver-delegation).

# Behaviour

## What the Admin can do

1. **Add a rule:** amount from, accounts, payment types and approvals needed.
2. **Reorder nothing:** rules have no order; the strictest match always wins (D1).
3. **Preview a payment:** type an amount, account and type and see which rule applies.
4. **Remove a rule:** waiting requests keep the rule they were opened under (D5).

## How a payment is matched

```mermaid
%% template: steps
flowchart LR
  A["1. Filter: keep rules for this account and type"]:::new
  B["2. Compare: keep rules whose amount is reached"]:::new
  C["3. Choose: the most approvals among those left"]:::new
  D["4. Open: a request for that many approvals"]:::changed
  E["5. Collect: different people, never the initiator"]:::changed
  A --> B --> C --> D --> E
```

## Northwind's policy, worked through

Rules: **A** from $10,000, all accounts, all types, 1 approval. **B** from $50,000, all accounts, all types, 2 approvals. **C** from $5,000, Payroll only, wires only, 1 approval.

| Payment | A | B | C | Approvals needed |
| --- | --- | --- | --- | --- |
| $8,000 bill payment from Operating | Dropped | Dropped | Dropped | None |
| $8,000 wire from Payroll | Dropped | Dropped | Kept | 1 |
| $12,000 bill payment from Operating | Kept | Dropped | Dropped | 1 |
| $75,000 wire from Payroll | Kept | Kept | Kept | 2 |

> [!WARNING]
> Removing the last rule switches approvals off. The page says so before it saves.

## What a person sees

- **Initiator:** "Needs 2 approvals · 1 of 2 so far · approved by Priya Shah".
- **Second approver:** the request stays in their inbox with "Priya Shah approved; one more needed".
- **The first approver:** sees the request as approved by them and still waiting; they cannot approve twice.

# Decisions

| # | Question | Decision | Blocks | Until answered | Status |
| --- | --- | --- | --- | --- | --- |
| Q1 | Must one of two approvals come from the Admin? | Proposed: an optional "one approval from the Admin" switch per rule. Two design partners asked for it, one against. | The switch on the rule form. | Any two eligible people satisfy a two-approval rule. | Open |
| Q2 | How are USDC amounts compared with dollar thresholds? | Proposed: 1 USDC counts as $1. | USDC payments matching rules. | USDC is compared 1:1. | Open |

| # | Area | Question | Decision | Not chosen | Status |
| --- | --- | --- | --- | --- | --- |
| D1 | Matching | Which rule applies when several match? | The one needing the most approvals; on a tie, either, since the outcome is the same. | First match in a list the Admin orders. | Decided |
| D2 | Matching | How many rules can a business have? | Ten. | Unlimited. | Decided |
| D3 | Approvals | Can one person give both approvals? | No. Two approvals are two different people, neither of them the initiator. | | Decided |
| D4 | Approvals | Who is told after the first approval? | Every remaining eligible approver, once more. | Nobody until expiry. | Decided |
| D5 | Changes | Does editing the rules affect waiting requests? | No. A request keeps the approvals it was opened with. | Re-evaluating waiting requests. | Decided |
| D6 | Changes | What does the existing single amount become? | One rule: from that amount, all accounts, all types, one approval. | | Decided |

# Requirements

| Area | # | Requirement | Accepted when |
| --- | --- | --- | --- |
| Rules | R1 | A rule needs an amount and approvals | Saving a rule without an amount or with 3 approvals is rejected. |
| Rules | R2 | At most ten rules | Saving an eleventh rule is rejected. |
| Rules | R3 | Only the Admin edits rules | A member with every grantable permission cannot save a rule. |
| Rules | R4 | The old amount becomes a rule | A business with a $10,000 policy has one $10,000 rule after the migration. |
| Matching | R5 | Account filter applies | A Payroll-only rule does not match a payment from Operating. |
| Matching | R6 | Type filter applies | A wires-only rule does not match an ACH payment. |
| Matching | R7 | The strictest rule wins | With a 1-approval and a 2-approval match, the request needs 2. |
| Matching | R8 | No match, no request | A payment matching no rule executes with no request. |
| Approvals | R9 | Two approvals are two people | The same approver approving twice is rejected. |
| Approvals | R10 | The initiator never counts | An initiator's approval is rejected even on a two-approval request. |
| Approvals | R11 | The second approval releases the payment | After the second approval the payment goes to execution once. |
| Approvals | R12 | One decline ends it | A decline after one approval declines the request and sends nothing. |
| Changes | R13 | Waiting requests keep their rule | Raising a rule to 2 approvals leaves a waiting 1-approval request at 1. |
| Changes | R14 | The preview matches reality | For 20 sample payments the preview and the evaluator agree. |

# Use Cases

## Set up Northwind's three rules

Changed · `/business/settings/approvals`

The single amount field becomes a list of rules written as sentences.

```stepper
## Start from the existing amount
Dana opens Approvals in Settings. Her $10,000 amount is already shown as the first rule: "From $10,000 · all accounts · all payment types · 1 approval".

## Add a rule for large payments
She chooses **Add rule**, types $50,000 and picks **2 approvals**. The sentence updates as she types.

## Add a rule for Payroll wires
She adds a third rule from $5,000, ticks **Payroll** under accounts and **Wire** under payment types.

## Check with a preview
In **Try a payment** she enters a $75,000 wire from Payroll. The page highlights rule B and says "Needs 2 approvals".

## Save
The review lists the three rules and says waiting requests are not affected. She saves.
```

<details>
<summary>The eleventh rule</summary>

**Add rule** is disabled with the tooltip "A policy can have up to ten rules."

</details>

## Approve as the second person

Changed · `/business/approvals`

- The inbox row shows "1 of 2 approvals" and who gave the first one.
- Approving completes the request; the row moves to Done with both names.
- The first approver sees the row as "You approved · waiting for one more".

<!-- implementation -->

# Architecture

## The evaluator learns rules; nothing else moves

Proposed. Only the policy evaluator and the request's approval count change. The approval service, inbox and notifications from [Payment approvals](/specs/payment-approvals) stay as they are.

```mermaid
%% template: system
flowchart LR
  subgraph web["Web app"]
    Settings["Policy settings · pages/settings"]:::changed
    Inbox["Approvals inbox · pages/approvals"]:::changed
  end
  subgraph approvals["modules/payment_approvals"]
    Eval["Policy evaluator · matchRules"]:::changed
    Svc["Approval service · decide"]:::changed
    Preview["Rule preview · tryPayment"]:::new
  end
  PayUC["Payment use cases"]:::unchanged
  DB[("approval_rule table")]:::new
  Req[("approval_request table")]:::changed

  Settings -->|"save rules, preview"| Preview
  Settings -->|"save rules"| DB
  PayUC -->|"needsApproval"| Eval
  Eval -->|"read rules"| DB
  Preview -->|"same matching"| Eval
  Eval -->|"approvals needed"| Svc
  Svc -->|"count decisions"| Req
  Inbox -->|"approve"| Svc
```

## What changes where

| Area | Where | What changes | Kind |
| --- | --- | --- | --- |
| Backend | `payment_approvals/domain/match_rules.ts` | Filter, compare, choose: the pure matching function. | New |
| Backend | `payment_approvals/application/needs_approval.ts` | Returns the approvals needed instead of a yes or no. | Changed |
| Backend | `payment_approvals/application/decide.ts` | Counts approvals; releases at the number needed. | Changed |
| Frontend | `pages/settings/approvals` | Rule list, rule form and Try a payment. | Changed |
| Frontend | `pages/approvals` | "1 of 2" progress on each row. | Changed |

# Data

```mermaid
erDiagram
  approval_policy ||--o{ approval_rule : holds
  approval_policy ||--o{ approval_request : governs
  approval_policy {
    uuid business_id PK
    boolean enabled
    bigint threshold_cents "removed after migration"
  }
  approval_rule {
    uuid id PK
    uuid business_id FK
    bigint from_cents
    int approvals_needed
    uuid[] account_ids "empty means all"
    text[] payment_kinds "empty means all"
  }
  approval_request {
    uuid id PK
    int approvals_needed "new"
    uuid rule_id FK "new"
    enum status
  }
  class approval_rule new
  class approval_policy,approval_request changed
```

## Rules

- **Pure matching:** `matchRules(rules, payment)` has no I/O so the preview and the evaluator cannot disagree.
- **Copied at open:** `approvals_needed` is copied onto the request when it opens (D5).
- **Empty means all:** an empty `account_ids` or `payment_kinds` matches every account or type.

## Columns

| Table | Column | Type | Change | Notes |
| --- | --- | --- | --- | --- |
| approval_rule | id | uuid | New | Primary key |
| approval_rule | business_id | uuid | New | → approval_policy.business_id |
| approval_rule | from_cents | bigint | New | Inclusive, at least 1 |
| approval_rule | approvals_needed | int | New | 1 or 2 |
| approval_rule | account_ids | uuid[] | New | Empty means all accounts |
| approval_rule | payment_kinds | text[] | New | Empty means all types |
| approval_request | approvals_needed | int | New | Copied from the matching rule |
| approval_request | rule_id | uuid | New | The rule that opened it, nullable after the rule is removed |
| approval_policy | threshold_cents | bigint | Removed | Moved into one rule (D6) |

# Behaviour

## A $75,000 wire needs two approvals

```mermaid
sequenceDiagram
  autonumber
  actor P as Priya
  actor S as Sam
  box Changed by this feature
    participant AS as Approval service
    participant EV as Policy evaluator
  end
  box Unchanged
    participant EX as Payment execution
  end
  AS->>EV: needsApproval($75,000 wire, Payroll)
  EV-->>AS: Rules A, B, C match, B needs 2
  P->>AS: Approve
  AS-->>P: 1 of 2, waiting for one more
  S->>AS: Approve
  AS->>EX: Start the wire
  AS-->>S: Approved, 2 of 2
```

## Refused: the same person twice

```mermaid
sequenceDiagram
  autonumber
  actor P as Priya
  box Changed by this feature
    participant AS as Approval service
  end
  P->>AS: Approve
  AS-->>P: 1 of 2
  P->>AS: Approve again, from another tab
  AS-->>P: 409 already_approved_by_you
```

<details>
<summary>The rule preview request and answer</summary>

```json
{
  "request": { "amountCents": 7500000, "accountId": "acc_payroll", "kind": "wire" },
  "response": { "matched": ["rule_a", "rule_b", "rule_c"], "applies": "rule_b", "approvalsNeeded": 2 }
}
```

</details>

# Edge Cases

| Case | Result | What happens |
| --- | --- | --- |
| A rule names an account that is later closed | Kept | The rule still lists it; it simply matches nothing new. |
| Only one eligible approver for a two-approval request | Kept | The request waits and expires after 7 days. The settings page warns about such accounts. |
| The same person approves twice | Rejected | 409 `already_approved_by_you`; the count stays at 1. |
| A decline after one approval | Denied | The request is declined; the earlier approval stays recorded. |
| A rule is removed while a request it opened waits | Kept | The request keeps its approvals needed; `rule_id` becomes null. |

# Security

- **Admin only:** saving rules requires the Admin, checked in the use case.
- **Counted on the server:** the approval count is computed from `approval_decision` rows inside the locked transaction, never sent by the client.
- **Audited:** every rule change writes an audit event with the rules before and after.

<!-- instructions -->

# Read first

Builds on [Payment approvals](/specs/payment-approvals). Read its Instructions first; everything here assumes that module exists.

# Settled rules

- The strictest matching rule wins (D1). At most ten rules (D2).
- Two approvals are two different people, never the initiator (D3).
- After the first of two approvals, notify the remaining eligible approvers once (D4).
- A request keeps the approvals it opened with (D5). The old threshold migrates to one rule (D6).

# Data changes

Create `approval_rule`. Add `approvals_needed` (not null, default 1) and `rule_id` (nullable) to `approval_request`. Migrate each enabled policy's `threshold_cents` into one rule, then drop the column.

# Backend work

1. `domain/match_rules.ts`: `(rules, payment) => { applies: Rule | null, approvalsNeeded: 0 | 1 | 2 }`. Pure.
2. `needs_approval.ts` returns `approvalsNeeded`. `open_request.ts` copies it and `rule_id`.
3. `decide.ts`: reject a second approval by the same person; release at `approvalsNeeded`.
4. `try_payment.ts` for the preview, Admin only.

# Acceptance tests

1. A rule without an amount, or with 3 approvals, is rejected.
2. An eleventh rule is rejected.
3. A non-Admin cannot save a rule.
4. A $10,000 policy becomes one $10,000 rule.
5. A Payroll-only rule does not match a payment from Operating.
6. A wires-only rule does not match an ACH payment.
7. With a 1-approval and a 2-approval match, the request needs 2.
8. A payment matching no rule executes with no request.
9. The same approver approving twice gets `already_approved_by_you`.
10. An initiator's approval is rejected on a two-approval request.
11. The second approval releases the payment to execution exactly once.
12. A decline after one approval declines the request.
13. Raising a rule leaves a waiting request's approvals needed unchanged.
14. For 20 sample payments, `tryPayment` and `needsApproval` agree.

# Open questions

- **Q1** (Admin as one of two): do not build the switch.
- **Q2** (USDC): compare 1:1 and leave a `TODO(Q2)` at the comparison.
