---
title: Payee verification
summary: Check the name on a recipient's bank account before the first payment goes to it.
parent: payments
---

# Summary

## What it does

When someone adds or first pays a recipient's bank account, the app asks the receiving bank whether the account holder's name matches the name we have. The person sees the answer before they send, and a mismatch has to be confirmed on purpose.

```mermaid
%% labels: always
flowchart LR
  Rec["Recipient · name we hold"]:::unchanged
  PM["Payment method · routing and account"]:::unchanged
  Check["Name check · asks the bank"]:::new
  Res["Result · match, close, no match"]:::new
  Pay["Payment · ACH or wire"]:::changed
  Rec -->|"has"| PM
  PM -->|"checked by"| Check
  Check -->|"returns"| Res
  Res -->|"shown before sending"| Pay
```

## Why

Two design partners lost money in 2026 to invoice-redirection fraud: a supplier's "new bank details" email that was not from the supplier. In both cases the account holder's name did not match the supplier's.

| | Today | Proposed |
| --- | --- | --- |
| New bank details | Accepted as typed. | Checked against the account holder's name. |
| A mismatch | Discovered when the real supplier chases payment. | Shown before the first payment, with the name the bank holds when it is close. |
| Policy for mismatches | None. | The Admin can block payments on "No match". |
| Evidence | None. | Each check is stored with its result and time. |

## Expected outcomes

- **Catch redirection fraud:** a changed account that belongs to someone else is flagged before money moves.
- **Fix typos early:** close matches suggest the right legal name.
- **Little friction:** a check takes under two seconds and runs once per payment method every 90 days.

## Not in this spec

- **USDC addresses:** wallets have no account holder name; covered by the Risk team's address screening.
- **International wires:** the name-check network covers US accounts only.
- **Incoming payments:** we only check where money goes, not where it comes from.

# Behaviour

## What people can do

1. **Add bank details:** the check runs as soon as routing and account numbers are entered.
2. **Read the result:** a badge next to the account says Match, Close match, No match or Unavailable.
3. **Accept a suggestion:** on a close match, update the recipient's name to the one the bank holds.
4. **Confirm a mismatch:** on No match, type the recipient's name again to send anyway, unless the Admin blocks it.
5. **Set the policy:** the Admin switches on "Block payments when the name does not match".

## Where the check sits

```mermaid
%% template: steps
flowchart LR
  A["1. Enter: routing and account numbers"]:::unchanged
  B["2. Check: ask the bank for the holder name"]:::new
  C["3. Show: the result before saving"]:::new
  D["4. Confirm: type the name again on No match"]:::new
  E["5. Pay: approvals and execution as today"]:::unchanged
  A --> B --> C --> D --> E
```

## The four results

| Result | Example | Send by default | With "Block no match" on | What the person sees |
| --- | --- | --- | --- | --- |
| Match | We hold "Harbor Lofts LLC"; the bank holds "HARBOR LOFTS LLC". | Allowed | Allowed | A green badge. Nothing else. |
| Close match | We hold "Harbour Lofts"; the bank holds "Harbor Lofts LLC". | Allowed | Allowed | "The bank has this account as Harbor Lofts LLC" with an Update name button. |
| No match | We hold "Harbor Lofts LLC"; the bank holds "J. Whitfield". | Allowed | Denied | A red badge. Sending asks the person to type the recipient's name again. |
| Unavailable | The bank is not in the network, or did not answer in 5 seconds. | Allowed | Allowed | A grey badge: "We could not check this account". |

> [!TIP]
> The bank's name is shown only on a close match. On No match we never reveal who actually holds the account.

# Decisions

| # | Area | Question | Decision | Not chosen | Status |
| --- | --- | --- | --- | --- | --- |
| D1 | Results | Do we show the bank's name on No match? | No. Only on a close match, where it helps fix a typo without revealing a stranger's name. | Always showing it. | Decided |
| D2 | Results | What counts as close? | The provider's score between 0.80 and 0.95; at or above 0.95 is a match. | Our own fuzzy matching. | Decided |
| D3 | Policy | Is blocking on No match the default? | No. Off by default; the Admin turns it on. | Blocking for everyone. | Decided |
| D4 | Freshness | How often is an account checked? | When added, then again before a payment if the last check is older than 90 days. | Before every payment. | Decided |
| D5 | Provider | Which network do we use? | Verity Account Name Check, already under contract for account opening. | Building on each bank's own API. | Decided |
| D6 | Failure | What if the check is unavailable? | The payment is allowed and the result says so; we never block on our own outage. | Blocking until it answers. | Decided |

# Requirements

| Area | # | Requirement | Accepted when |
| --- | --- | --- | --- |
| Checking | R1 | New bank details are checked | Adding a payment method stores one check result. |
| Checking | R2 | Old checks are repeated | Paying to an account last checked 91 days ago runs a new check first. |
| Checking | R3 | Recent checks are reused | Paying to an account checked 10 days ago runs no new check. |
| Checking | R4 | Slow answers count as unavailable | A provider answer after 5 seconds is stored as Unavailable. |
| Results | R5 | Scores map to results | 0.97 is Match, 0.86 is Close match, 0.40 is No match. |
| Results | R6 | The bank's name shows only when close | The API returns `bankName` for Close match and never for No match. |
| Results | R7 | A suggestion updates the name | Accepting a close match updates the recipient's name and re-checks as Match. |
| Sending | R8 | No match needs typing the name | Sending to a No match account without the typed name is rejected. |
| Sending | R9 | Blocking stops No match payments | With blocking on, a No match payment is rejected even with the typed name. |
| Sending | R10 | Our outage never blocks | With the provider down, the payment is allowed and marked Unavailable. |
| Policy | R11 | Only the Admin sets blocking | A non-Admin cannot change "Block no match". |
| Policy | R12 | Every check is kept | Each check stores the score, result, time and who triggered it. |

# Use Cases

## Add a supplier's bank details

Changed · `/business/recipients/$id/payment-methods/new`

- The result badge appears under the account number field within two seconds.
- A close match shows the bank's name and an **Update name** button.
- Saving is never blocked; only paying can be.

<details>
<summary>No match</summary>

The badge is red: "This account is not in the name Harbor Lofts LLC. If you were sent new bank details by email, call the supplier on a number you already have."

</details>

<details>
<summary>Unavailable</summary>

The badge is grey: "We could not check this account. You can still pay it." A **Try again** link re-runs the check.

</details>

## Send to an account that does not match

Changed · `/business/payments/new`

- The review step repeats the red badge above the amount.
- **Send** is replaced by a field: "Type the recipient's name to confirm".
- With blocking on, the review says "Your Admin blocks payments to accounts that do not match" and offers no way to send.

<!-- implementation -->

# Architecture

```mermaid
%% template: system
flowchart LR
  subgraph web["Web app"]
    PMForm["Payment method form · recipients"]:::changed
    Review["Payment review · payments/new"]:::changed
  end
  subgraph api["API · apps/api-badger"]
    subgraph recipients["modules/recipients"]
      PMSvc["Payment methods · add, update"]:::changed
      NameCheck["Name check · checkAccountName"]:::new
    end
    PayUC["Payment use cases · ACH, wire"]:::changed
  end
  Verity["Verity name check · external"]:::separate
  DB[("name_check table")]:::new

  PMForm -->|"add bank details"| PMSvc
  PMSvc -->|"check now"| NameCheck
  Review -->|"send, typed name"| PayUC
  PayUC -->|"fresh result?"| NameCheck
  NameCheck -->|"POST /v2/name-check"| Verity
  NameCheck -->|"store result"| DB
```

## What changes where

| Area | Where | What changes | Kind |
| --- | --- | --- | --- |
| Backend | `modules/recipients/application/check_account_name.ts` | Calls Verity, maps the score, stores the result. | New |
| Backend | `modules/recipients/application/add_payment_method.ts` | Runs a check after saving. | Changed |
| Backend | `modules/money_movement` send use cases | Re-check when stale; require the typed name on No match; honour blocking. | Changed |
| Backend | `core/integrations/verity` | Client already used by account opening; one new endpoint. | Changed |
| Frontend | Payment method form and payment review | Result badge, Update name, typed confirmation. | Changed |

# Data

```mermaid
erDiagram
  recipients ||--o{ payment_methods : has
  payment_methods ||--o{ name_check : "checked by"
  businesses ||--o| approval_policy : has
  recipients {
    uuid id PK
    text name
  }
  payment_methods {
    uuid id PK
    uuid recipient_id FK
    text routing_number
    text account_last4
    uuid latest_check_id FK "new"
  }
  name_check {
    uuid id PK
    uuid payment_method_id FK
    numeric score
    enum result
    text bank_name "only kept for close"
    uuid triggered_by FK
    timestamp checked_at
  }
  approval_policy {
    uuid business_id PK
    boolean block_name_mismatch "new"
  }
  class name_check new
  class payment_methods,approval_policy changed
  class recipients unchanged
```

## Rules

- **Close only:** `bank_name` is stored only for Close match and is null otherwise (D1).
- **Append only:** checks are never updated; the latest is linked from the payment method.
- **One switch:** "Block no match" lives on the existing approval policy row, so one settings page holds both.

# Behaviour

## A new account is checked

```mermaid
sequenceDiagram
  autonumber
  actor D as Dana
  box Changed by this feature
    participant W as Web app
    participant PM as Payment methods
  end
  box New in this feature
    participant NC as Name check
  end
  box Separate
    participant V as Verity
  end
  D->>W: Enters routing and account for Harbor Lofts
  W->>PM: Add payment method
  PM->>NC: checkAccountName
  NC->>V: Name check, 5 second timeout
  alt Score 0.95 or more
    V-->>NC: 0.97
    NC-->>W: Match
  else Score 0.80 to 0.95
    V-->>NC: 0.86, HARBOR LOFTS LLC
    NC-->>W: Close match, with the bank's name
  else Below 0.80
    V-->>NC: 0.40
    NC-->>W: No match, no name
  else No answer in 5 seconds
    NC-->>W: Unavailable
  end
```

## Refused: blocking is on

```mermaid
sequenceDiagram
  autonumber
  actor A as Alex
  box Changed by this feature
    participant W as Web app
    participant UC as ACH use case
  end
  box New in this feature
    participant NC as Name check
  end
  A->>W: Sends $4,300 with the typed name
  W->>UC: POST /ach
  UC->>NC: Latest result for this account
  NC-->>UC: No match, checked 3 days ago
  Note over UC: The policy blocks No match payments
  UC-->>W: 422 name_mismatch_blocked
```

# Edge Cases

| Case | Result | What happens |
| --- | --- | --- |
| Verity is down | Allowed | The result is Unavailable and the payment goes ahead (D6). |
| The recipient's name is edited after a Match | Changed | The next payment re-checks, since the name we hold changed. |
| A close match suggestion is declined | Kept | The name stays as typed; the badge stays Close match. |
| The same account is added to two recipients | Kept | Each recipient has its own check against its own name. |
| Blocking is turned on with No match accounts saved | Denied | Future payments to them are rejected; saved details are not removed. |

# Security

- **No name leaks:** on No match the bank's name is neither shown, stored nor logged (D1).
- **Account numbers stay masked:** only the last four digits are stored with a check; the full number goes to Verity over mTLS and is not logged.
- **Audited:** each check, each typed confirmation and each change to "Block no match" writes an audit event.

<!-- instructions -->

# Read first

Spec state: **Approved**. No open questions. The Verity client exists in `core/integrations/verity`; read its README for credentials in local development.

# Settled rules

- Show the bank's name only on Close match (D1). Score 0.95 or more is Match, 0.80 to 0.95 Close match (D2).
- Blocking on No match is off by default (D3). Re-check after 90 days (D4). Never block on our own outage (D6).

# API contract

```json
{
  "paymentMethodId": "pm_4Hs1",
  "result": "close_match",
  "score": 0.86,
  "bankName": "HARBOR LOFTS LLC",
  "checkedAt": "2026-11-28T14:02:11Z"
}
```

`bankName` is present only when `result` is `close_match`. Send endpoints accept `confirmedRecipientName` and return `name_confirmation_required` (422) or `name_mismatch_blocked` (422).

# Acceptance tests

1. Adding a payment method stores one check result.
2. Paying to an account last checked 91 days ago runs a new check first.
3. Paying to an account checked 10 days ago runs no new check.
4. A provider answer after 5 seconds is stored as Unavailable.
5. Scores 0.97, 0.86 and 0.40 map to Match, Close match and No match.
6. `bankName` is returned for Close match and never for No match.
7. Accepting a close match updates the recipient's name and re-checks as Match.
8. Sending to a No match account without the typed name returns `name_confirmation_required`.
9. With blocking on, a No match payment returns `name_mismatch_blocked` even with the typed name.
10. With the provider down, the payment is allowed and marked Unavailable.
11. A non-Admin cannot change "Block no match".
12. Each check stores score, result, time and who triggered it.

# Verification

```bash
pnpm --filter=api-badger test modules/recipients
pnpm --filter=api-badger test:integration name_check
```
