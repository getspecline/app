---
title: Payment approvals
summary: Payments above a business's threshold wait for a second person to approve them.
parent: payments
---

# Summary

## What it does

A business sets one approval policy: payments at or above an amount wait until someone who may approve on that account says yes. Everyone who could approve hears about it at once, and the first decision wins.

```mermaid
%% labels: always
flowchart LR
  Pay["Payment · bill, ACH, wire, USDC"]:::unchanged
  Pol["Approval policy · one per business"]:::new
  Req["Approval request · waits for a decision"]:::new
  App["Approver · holds Approve payments"]:::separate
  Exec["Execution · sends the money"]:::unchanged
  Pay -->|"is checked against"| Pol
  Pol -->|"opens when needed"| Req
  App -->|"approves or declines"| Req
  Req -->|"releases"| Exec
```

## Why

| | Today | Proposed |
| --- | --- | --- |
| A $40,000 wire | Sent the moment anyone presses Send. | Waits for an approver on the funding account. |
| Who checks large payments | Whoever the finance lead asks in Slack, outside the app. | Every member with Approve payments on that account, inside the app. |
| Paying yourself | Nothing stops it. | The person who started a payment can never approve it. |
| Proof of who agreed | Screenshots in a shared drive. | Each decision is stored with the person, time and reason. |

## Expected outcomes

- **Second pair of eyes:** every payment at or above the threshold is approved by someone other than its initiator.
- **No waiting on one person:** every eligible approver is told at once; the first decision wins.
- **Clear status:** the initiator always sees who can approve and how long the request has left.
- **Small payments stay fast:** payments under the threshold go out exactly as they do today.

## Not in this spec

- **Several thresholds and two approvers:** tiers by amount and account are in [Approval thresholds](/specs/approval-thresholds).
- **Covering for someone on leave:** handing approvals to a delegate is in [Approver delegation](/specs/approver-delegation).
- **Who may approve:** the Approve payments permission and its accounts belong to [Permissioning](/specs/permissioning).

# Behaviour

## What people can do

1. **Switch approvals on:** the Admin turns on the policy and sets the amount, suggested at $10,000.
2. **Start a payment:** nothing changes for the initiator until the amount reaches the threshold.
3. **Wait for approval:** the payment shows *Waiting for approval* with the approvers' names and the time left.
4. **Approve:** an approver checks the payment and approves it. It goes to execution at once.
5. **Decline:** an approver declines with a short reason. The initiator is told; nothing is sent.
6. **Cancel:** the initiator cancels a payment that is still waiting.

## Where this feature starts and stops

Approvals only decides whether a payment may go. Who may start it and how it is sent belong elsewhere.

```mermaid
%% template: steps
flowchart LR
  A["1. Initiate: permission checked by Permissioning"]:::separate
  B["2. Evaluate: the policy decides if approval is needed"]:::new
  C["3. Notify: every eligible approver hears at once"]:::new
  D["4. Decide: the first approve or decline wins"]:::new
  E["5. Execute: the payment workflow sends it"]:::unchanged
  A --> B --> C --> D --> E
```

> [!NOTE]
> **Boundary:** approvals asks Permissioning who may approve on an account (`membersWith`). It never stores its own list of approvers.

## Who can approve, worked through

Northwind Trading requires approval from $10,000. Priya is an Approver on Operating and Payroll, Sam is an Approver on Payroll only, and Alex is a Payments operator.

| Payment | Priya | Sam | Alex | Why |
| --- | --- | --- | --- | --- |
| $18,000 wire from Operating, started by Alex | Allowed | Denied | Denied | Only Priya approves on Operating; Alex started it. |
| $12,500 ACH from Payroll, started by Priya | Denied | Allowed | Denied | Priya started it, so she cannot approve it (D2). |
| $40,000 bill payment from Payroll, started by Alex | Allowed | Allowed | Denied | Both approve on Payroll; the first decision wins (D6). |
| $9,800 ACH from Operating, started by Alex | Nothing | Nothing | Nothing | Under $10,000: no request is opened. |

## What a request goes through

```mermaid
stateDiagram-v2
  [*] --> Pending: amount reaches the threshold
  Pending --> Approved: an approver approves
  Pending --> Declined: an approver declines
  Pending --> Cancelled: the initiator cancels
  Pending --> Expired: 7 days pass
  Pending --> Pending: amount, account or recipient edited
  Approved --> [*]: handed to execution
  Declined --> [*]
  Cancelled --> [*]
  Expired --> [*]
```

## What a person sees

- **Initiator:** the payment shows *Waiting for approval*, the approvers who were told, and "Expires in 6 days".
- **Approver:** the request is first in the Approvals inbox with amount, account, recipient and who started it.
- **Anyone else:** the payment's status, without Approve or Decline buttons.

# Decisions

| # | Question | Decision | Blocks | Until answered | Status |
| --- | --- | --- | --- | --- | --- |
| Q1 | What happens to a waiting request when its last eligible approver loses Approve payments? | Proposed: it stays waiting and the Admin is told that nobody can approve it. | The "nobody can approve" notification. | The request waits until it expires. | Open |
| Q2 | Do transfers between the business's own accounts need approval? | Proposed: no, since the money stays in the business. To confirm with two design partners. | Internal transfers using the policy. | Internal transfers follow the policy like any payment. | Open |

| # | Area | Question | Decision | Not chosen | Status |
| --- | --- | --- | --- | --- | --- |
| D1 | Policy | How many policies does a business have? | One, with one amount that applies to every payment type. Tiers come in Approval thresholds. | One policy per account. | Decided |
| D2 | Policy | Can the initiator approve their own payment? | Never, whatever their roles. | Allowing it for the Admin. | Decided |
| D3 | Policy | Do the Admin's own payments need approval? | No, unless the business switches on "Approve the Admin's payments too". | Always requiring it. | Decided |
| D4 | Policy | Is the policy on for new businesses? | Off. The Admin turns it on; the suggested amount is $10,000. | On at $5,000 for everyone. | Decided |
| D5 | Requests | How long does a request wait? | 7 days, then it expires and nothing is sent. | No expiry. | Decided |
| D6 | Requests | What if two approvers act at once? | The first decision wins; the second person sees what was decided and by whom. | Requiring both. | Decided |
| D7 | Requests | What does editing a waiting payment do? | A change to amount, account or recipient restarts the request. A memo change does not. | Blocking edits while waiting. | Decided |
| D8 | Deciding | Does a decline need a reason? | Yes, 1 to 280 characters, shown to the initiator. | An optional reason. | Decided |
| D9 | Deciding | Is approving protected by a second factor? | Yes: a passkey or SMS code when the last one is older than 15 minutes. | Asking on every approval. | Decided |

# Requirements

| Area | # | Requirement | Accepted when |
| --- | --- | --- | --- |
| Policy | R1 | Only the Admin changes the policy | A member with every other permission cannot save the policy. |
| Policy | R2 | Payments under the amount are untouched | A $9,999.99 payment with a $10,000 policy executes with no request. |
| Policy | R3 | The amount is inclusive | A $10,000.00 payment with a $10,000 policy opens a request. |
| Policy | R4 | The Admin's payments skip approval by default | An Admin's $50,000 wire executes with no request while the switch is off. |
| Requests | R5 | Eligible approvers come from Permissioning | The request lists exactly the members `membersWith` returns, minus the initiator. |
| Requests | R6 | A request expires after 7 days | A request created 7 days ago is Expired and its payment is cancelled. |
| Requests | R7 | Editing restarts the request | Changing the amount of a waiting payment closes the old request and opens a new one. |
| Requests | R8 | The initiator can cancel | Cancelling a waiting payment marks the request Cancelled and sends nothing. |
| Deciding | R9 | The initiator never approves | Approving one's own payment is rejected, even as an Approver. |
| Deciding | R10 | The first decision wins | Of two simultaneous approvals, one succeeds and the other gets a conflict. |
| Deciding | R11 | A decline needs a reason | Declining with an empty reason is rejected. |
| Deciding | R12 | Approving needs a recent second factor | Approving 16 minutes after the last step-up asks for a passkey or code. |
| Notifications | R13 | Every eligible approver is told | Opening a request notifies each eligible approver once, by email and in the app. |
| Notifications | R14 | The initiator hears the outcome | Approve, decline and expiry each notify the initiator once. |

# Use Cases

## Turn approvals on

New · `/business/settings/approvals`

The Admin finds approvals under Settings, next to Team and Roles.

- One switch, one amount field, and the switch for the Admin's own payments.
- The page lists who can approve on each account today, from Permissioning, so gaps are visible before saving.
- An account with no approver shows a warning: payments from it will wait until they expire.

<details>
<summary>An account nobody can approve on</summary>

The list shows **Tax reserve · nobody can approve** with a link to Team. Saving is still allowed.

</details>

## Approve or decline a payment

New · `/business/approvals`

A new Approvals inbox, with a count in the navigation for anyone who can approve.

- Newest first, with amount, funding account, recipient, initiator and time left.
- Approve asks for a passkey when the last step-up is older than 15 minutes (D9).
- Decline opens a reason field, required, up to 280 characters (D8).

<details>
<summary>Someone else decided first</summary>

The row turns grey and says **Approved by Priya Shah, 2 minutes ago**. The buttons are gone.

</details>

## See why a payment is waiting

Changed · `/business/payments/$id`

The payment page gains an Approval panel above the timeline.

- *Waiting for approval* with the approvers' names, and "Expires in 6 days".
- A Cancel payment button for the initiator.
- After a decision: who decided, when, and the reason for a decline.

<!-- implementation -->

# Architecture

## One new module between the payment use cases and execution

Proposed, not built. Every payment use case calls the approval service after its permission check and before it hands the payment to execution.

```mermaid
%% template: system
flowchart LR
  subgraph web["Web app · apps/web-247-banking"]
    Inbox["Approvals inbox · pages/approvals"]:::new
    PayPage["Payment page · pages/payments"]:::changed
    PolicyPage["Policy settings · pages/settings"]:::new
  end
  subgraph api["API · apps/api-badger"]
    Handlers["Approval handlers · effect/"]:::new
    subgraph approvals["modules/payment_approvals"]
      Svc["Approval service · decide, cancel"]:::new
      Eval["Policy evaluator · needsApproval"]:::new
      Expiry["Expiry job · every 15 minutes"]:::new
    end
    PayUC["Payment use cases · bill_pay, transfers"]:::changed
    BA["BusinessAccess · membersWith"]:::separate
    Exec["Payment execution · workflows"]:::unchanged
    Notify["Notifications · email and in-app"]:::unchanged
  end
  DB[("Approval tables · policy, requests")]:::new

  Inbox -->|"approve, decline"| Handlers
  PolicyPage -->|"save policy"| Handlers
  PayPage -->|"cancel"| Handlers
  Handlers --> Svc
  PayUC -->|"needsApproval"| Eval
  Eval -->|"open request"| Svc
  Svc -->|"who may approve"| BA
  Svc -->|"read and write"| DB
  Svc -->|"approved payment"| Exec
  Svc -.->|"request opened, decided"| Notify
  Expiry -->|"expire after 7 days"| Svc
```

## What the approval service answers

- **`needsApproval`:** does this payment need a request? Reads the policy and the initiator's role; no side effects.
- **`open`:** opens a request and notifies the eligible approvers.
- **`decide`:** approves or declines, once. The first decision wins (D6).
- **`cancel`:** the initiator withdraws a waiting payment.

## What changes where

| Area | Where | What changes | Kind |
| --- | --- | --- | --- |
| Backend | `modules/payment_approvals` | Policy, requests, decisions and the expiry job. | New |
| Backend | `modules/bill_pay/application/pay_bill.ts` | Calls `needsApproval` after the permission check; hands over or executes. | Changed |
| Backend | `modules/money_movement` send use cases | The same hand-over for ACH, wire and USDC. | Changed |
| Backend | `workflows/bill_payment_execution` | Started by the approval service instead of `pay_bill` when approval was needed. | Unchanged |
| Shared | `packages/frontyr-api/approvals.ts` | Policy, request and decision contract. | New |
| Frontend | `areas/business/pages/approvals` | Approvals inbox. | New |
| Frontend | `areas/business/pages/payments/[id].tsx` | Approval panel and Cancel payment. | Changed |
| Other team | Permissioning | Supplies `membersWith`; unchanged by this spec. | Separate |

# Data

## Three new tables, two changed

```mermaid
erDiagram
  businesses ||--o| approval_policy : has
  businesses ||--o{ approval_request : owns
  approval_request ||--o{ approval_decision : records
  approval_request ||--o| bill_payments : holds
  approval_request ||--o| transfers : holds
  businesses {
    uuid id PK
    text name
  }
  approval_policy {
    uuid business_id PK, FK
    boolean enabled
    bigint threshold_cents
    boolean include_admin
    timestamp updated_at
  }
  approval_request {
    uuid id PK
    uuid business_id FK
    text payment_kind
    uuid payment_id
    uuid initiator_id FK
    enum status
    timestamp expires_at
  }
  approval_decision {
    uuid id PK
    uuid request_id FK
    uuid approver_id FK
    enum decision
    text reason
  }
  bill_payments {
    uuid id PK
    uuid funding_account_id FK
    uuid approval_request_id FK "new"
  }
  transfers {
    uuid id PK
    uuid source_account_id FK
    uuid approval_request_id FK "new"
  }
  class approval_policy,approval_request,approval_decision new
  class bill_payments,transfers changed
  class businesses unchanged
```

## Rules

- **One open request per payment:** a partial unique index on `(payment_kind, payment_id)` where `status = 'pending'`.
- **Amounts in cents:** `threshold_cents` and payment amounts are compared as integers in the payment's currency.
- **Decisions are never edited:** a restarted request is a new row; the old one is closed as `superseded`.
- **No approver lists:** who may approve is asked from Permissioning at the moment of deciding.

## Columns

| Table | Column | Type | Change | Notes |
| --- | --- | --- | --- | --- |
| approval_policy | business_id | uuid | New | Primary key, → businesses.id |
| approval_policy | enabled | boolean | New | Default false (D4) |
| approval_policy | threshold_cents | bigint | New | Suggested 1,000,000 ($10,000) |
| approval_policy | include_admin | boolean | New | "Approve the Admin's payments too" (D3) |
| approval_request | id | uuid | New | Primary key |
| approval_request | payment_kind | text | New | `bill_payment`, `ach`, `wire`, `usdc` |
| approval_request | payment_id | uuid | New | The held payment |
| approval_request | initiator_id | uuid | New | → auth_organization_member.id |
| approval_request | status | enum | New | `pending`, `approved`, `declined`, `cancelled`, `expired`, `superseded` |
| approval_request | expires_at | timestamp | New | Created at plus 7 days (D5) |
| approval_decision | approver_id | uuid | New | → auth_organization_member.id |
| approval_decision | decision | enum | New | `approved` or `declined` |
| approval_decision | reason | text | New | Required for `declined`, max 280 (D8) |
| bill_payments | approval_request_id | uuid | New | Nullable; set while held |
| transfers | approval_request_id | uuid | New | Nullable; set while held |

# Behaviour

## A wire waits, then is approved

Alex sends an $18,000 wire from Operating. Priya approves it from her phone.

```mermaid
sequenceDiagram
  autonumber
  actor A as Alex
  actor P as Priya
  box Changed by this feature
    participant W as Web app
    participant UC as Wire use case
  end
  box New in this feature
    participant AS as Approval service
  end
  box Separate: Permissioning
    participant BA as BusinessAccess
  end
  box Unchanged
    participant EX as Payment execution
  end
  A->>W: Sends $18,000 from Operating
  W->>UC: POST /wires
  UC->>AS: needsApproval(wire, $18,000, Alex)
  AS-->>UC: Yes, the policy starts at $10,000
  UC->>AS: open(wire)
  AS->>BA: membersWith(payment.approve, Operating)
  BA-->>AS: Priya, Dana
  Note over AS: Alex is left out: he started it (D2)
  AS-->>W: Waiting for approval
  P->>W: Approves, with a passkey
  W->>AS: decide(request, approved)
  AS->>EX: Start the wire
  AS-->>W: Approved by Priya
```

## Refused: approving your own payment

Priya holds Approve payments on Payroll and started this ACH herself.

```mermaid
sequenceDiagram
  autonumber
  actor P as Priya
  box Changed by this feature
    participant W as Web app
  end
  box New in this feature
    participant AS as Approval service
  end
  P->>W: Opens her own $12,500 ACH
  Note over W: No Approve button: she started it
  P->>W: Calls the API directly
  W->>AS: decide(request, approved) as Priya
  AS-->>W: 403 initiator_cannot_approve
  Note over AS: Nothing changes, the request still waits
```

## A request expires

```mermaid
sequenceDiagram
  autonumber
  box New in this feature
    participant J as Expiry job
    participant AS as Approval service
  end
  box Unchanged
    participant N as Notifications
  end
  loop Every 15 minutes
    J->>AS: Requests past expires_at
    AS->>AS: Mark Expired, cancel the payment
    AS->>N: Tell the initiator
  end
```

# Edge Cases

| Case | Result | What happens |
| --- | --- | --- |
| Two approvers press Approve within a second | Conflict | The first wins; the second sees "Approved by Priya Shah" and nothing is sent twice. |
| The initiator tries to approve through the API | Denied | 403 `initiator_cannot_approve`; the request keeps waiting. |
| The amount is edited while waiting | Dropped | The old request is closed as superseded and a new one opens for the new amount. |
| The policy is switched off with requests waiting | Kept | Waiting requests stay; only new payments skip approval. |
| Nobody can approve on the funding account | Kept | The request waits and expires after 7 days (Q1 may change this). |
| The approver's role is removed mid-review | Denied | Their decision is rejected on the next request; others can still decide. |
| The payment fails at execution after approval | Unchanged | Execution's existing failure handling applies; the approval stays recorded. |

# Security

- **The backend decides:** eligibility is checked in `decide`, not only by hiding buttons.
- **Asked fresh:** who may approve comes from `BusinessAccess` at the moment of deciding, never cached.
- **Step-up on approve:** approving requires a passkey or SMS code from the last 15 minutes (D9).
- **Audited:** opening, deciding, cancelling and expiring each write an audit event with the actor and the payment.
- **Nothing leaks:** an approver sees only the funding account, amount, recipient name and initiator; never the recipient's full account number.

<!-- instructions -->

# Read first

Feature ID: `payment-approvals`. Spec state: **Approved**, with two open questions (Q1, Q2) that do not block steps 1 to 3 of the delivery order.

1. The Design and Implementation parts of this spec. Decisions D1 to D9 are settled.
2. [Permissioning](/specs/permissioning): `BusinessAccess.membersWith` and `require` are what you call. Do not reimplement them.
3. `apps/api-badger/AGENTS.md` and `docs/effect/index.md` before writing Effect code.

# What exists today

- `modules/bill_pay/application/pay_bill.ts` executes immediately after validation.
- `modules/money_movement/application/send_wire.ts`, `send_ach.ts`, `send_usdc.ts` do the same.
- `workflows/bill_payment_execution/` is started directly by `pay_bill`.
- There is no approvals module and no approval table.

# Settled rules

- One policy per business, one inclusive threshold in cents, off by default (D1, D4).
- The initiator can never approve (D2). The Admin's payments skip approval unless `include_admin` is true (D3).
- A request expires 7 days after it opens (D5). The first decision wins (D6).
- Editing amount, account or recipient supersedes the request and opens a new one; memo edits do not (D7).
- Declines need a reason of 1 to 280 characters (D8). Approving needs a step-up from the last 15 minutes (D9).

# Data changes

Create `approval_policy`, `approval_request` and `approval_decision` as in the Data tab. Add nullable `approval_request_id` to `bill_payments` and `transfers`. Add the partial unique index on `approval_request (payment_kind, payment_id) where status = 'pending'`.

# Backend work

1. `modules/payment_approvals/application/needs_approval.ts`: pure read of the policy.
2. `open_request.ts`, `decide.ts`, `cancel.ts`, `expire.ts`, one use case each, locking the request row with `for update` before changing it.
3. Change `pay_bill` and the three send use cases: after the permission check, call `needsApproval`; if true, `open` and return `pending_approval`; otherwise execute as today.
4. Register the expiry job to run every 15 minutes.

# API contract

```json
{
  "id": "apr_7Qd2",
  "payment": { "kind": "wire", "id": "wir_91Kc", "amountCents": 1800000, "fundingAccount": "Operating" },
  "initiator": { "id": "mem_alex", "name": "Alex Morgan" },
  "status": "pending",
  "eligibleApprovers": [{ "id": "mem_priya", "name": "Priya Shah" }],
  "expiresAt": "2026-12-07T15:04:00Z"
}
```

- `GET /approvals?status=pending`, `POST /approvals/:id/decision` with `{ "decision": "approved" | "declined", "reason"?: string }`, `POST /approvals/:id/cancel`.
- `GET /settings/approvals`, `PUT /settings/approvals` (Admin only).
- Errors: `initiator_cannot_approve` (403), `not_an_approver` (403), `already_decided` (409), `step_up_required` (401), `reason_required` (400).

# Frontend work

- Approvals inbox at `/business/approvals`, with a pending count in the navigation for members holding `payment.approve` anywhere.
- Approval panel on the payment page; Cancel payment for the initiator only.
- Policy settings page under Settings, Admin only.

# Delivery order

1. Tables, `needsApproval`, `open`, `decide`, `cancel`, behind a per-environment flag.
2. Bill pay hand-over and the Approvals inbox.
3. ACH, wire and USDC hand-over, expiry job, notifications.
4. Policy settings page; remove the flag.

# Acceptance tests

1. A member who is not the Admin cannot save the policy.
2. A $9,999.99 payment with a $10,000 policy executes with no request.
3. A $10,000.00 payment with a $10,000 policy opens a request.
4. An Admin's $50,000 wire executes with no request while `include_admin` is false.
5. A request lists exactly the members `membersWith` returns, minus the initiator.
6. A request older than 7 days is Expired and its payment cancelled.
7. Changing the amount of a waiting payment supersedes the request and opens a new one.
8. Cancelling a waiting payment marks the request Cancelled and sends nothing.
9. Approving one's own payment is rejected with `initiator_cannot_approve`.
10. Of two concurrent approvals, exactly one succeeds and the other gets `already_decided`.
11. Declining with an empty reason is rejected with `reason_required`.
12. Approving 16 minutes after the last step-up returns `step_up_required`.
13. Opening a request notifies each eligible approver once by email and in the app.
14. Approve, decline and expiry each notify the initiator once.

# Verification

```bash
pnpm --filter=api-badger test modules/payment_approvals
pnpm --filter=api-badger test:integration payment_approvals
pnpm --filter=web-247-banking test approvals
```

# Open questions

- **Q1** (nobody can approve): build nothing for it; requests simply expire.
- **Q2** (internal transfers): route internal transfers through the policy like any payment until answered.
