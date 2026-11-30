---
title: Scheduled bill payments
summary: Pay a bill on a chosen date, once or every month, instead of remembering to press Pay.
parent: payments
---

# Summary

## What it does

When paying a bill, a person chooses **Pay on a date** instead of **Pay now**, and optionally **Repeat monthly**. The payment is checked and approved up front, then sent automatically on its date.

```mermaid
%% labels: always
flowchart LR
  Bill["Bill · from a supplier"]:::unchanged
  Sched["Schedule · date and repeat"]:::new
  Appr["Payment approvals · up front"]:::separate
  Run["Daily run · 07:00 Eastern"]:::new
  Pay["Bill payment · sent on the date"]:::changed
  Bill -->|"paid by"| Sched
  Sched -->|"approved once by"| Appr
  Run -->|"picks up due"| Sched
  Run -->|"creates"| Pay
```

## Why

In our interviews, 9 of 12 finance leads pay recurring suppliers from a calendar reminder. Two had paid rent late in the last quarter because the reminder fired during a holiday.

| | Today | Proposed |
| --- | --- | --- |
| Paying on a date | A calendar reminder, then Pay now. | Pay on a date, chosen when the bill arrives. |
| Monthly rent and retainers | Re-entered every month. | Repeat monthly until cancelled or an end date. |
| Approval | Requested on the day, often too late. | Requested when scheduling, days ahead. |
| Not enough money on the day | The payment fails at the bank. | Checked at 07:00 and again at 12:00, with a warning the day before. |

## Expected outcomes

- **On time without reminders:** a scheduled payment is submitted on its date without anyone opening the app.
- **Approval is never the bottleneck:** approvers get days, not hours, to decide.
- **No surprises:** the person who scheduled it hears the day before if the balance looks short.

## Not in this spec

- **Other payment types:** scheduled ACH, wires and USDC come after bill pay.
- **Paying on the due date automatically:** "pay 2 days before due" is a later step.
- **Weekly or custom repeats:** only monthly in this version.

# Behaviour

## What people can do

1. **Schedule:** choose a send date up to 365 days ahead, at least one business day out.
2. **Repeat:** repeat monthly on the same day, with an optional end date or number of payments.
3. **See what is coming:** a Scheduled tab on Bill pay lists every upcoming payment with its date and status.
4. **Edit or cancel:** change the amount, date or account until 07:00 Eastern on the send date.
5. **Skip one:** skip a single occurrence of a repeating payment without cancelling the rest.

## From scheduling to paid

```mermaid
%% template: steps
flowchart LR
  A["1. Schedule: permission checked, date chosen"]:::new
  B["2. Approve: request opens days ahead"]:::separate
  C["3. Remind: the day before, if funds look short"]:::new
  D["4. Submit: daily run at 07:00 Eastern"]:::new
  E["5. Execute: bill payment workflow sends it"]:::unchanged
  A --> B --> C --> D --> E
```

## When things happen

| When | What happens |
| --- | --- |
| When scheduling | The permission on the funding account is checked; an approval request opens if the policy needs one. |
| The business day before, 13:00 Eastern | The initiator gets a reminder; if the available balance is below the amount, it says so in the subject line. |
| Send date, 07:00 Eastern | The daily run checks funds and submits the payment. |
| Send date, 12:00 Eastern | One retry for payments skipped at 07:00 for lack of funds. |
| Send date, 14:00 Eastern | ACH cut-off. Submitted payments arrive the next business day. |

> [!IMPORTANT]
> A scheduled payment that is not approved by 07:00 on its send date is **not** sent late without telling anyone: it moves to the next business day and the initiator is told each day until it is approved or the request expires.

## What a scheduled payment goes through

```mermaid
stateDiagram-v2
  [*] --> WaitingForApproval: needs approval
  [*] --> Scheduled: no approval needed
  WaitingForApproval --> Scheduled: approved
  WaitingForApproval --> Cancelled: declined or expired
  Scheduled --> Submitted: daily run, funds available
  Scheduled --> Skipped: still short after the 12:00 retry
  Scheduled --> Cancelled: cancelled by a person
  Submitted --> Paid: execution succeeds
  Paid --> [*]
  Skipped --> [*]
  Cancelled --> [*]
```

## Repeating payments, worked through

Northwind pays $6,200 rent to Harbor Lofts on the 1st, repeating until 1 June 2027.

| Occurrence | Send date | What happens | Status |
| --- | --- | --- | --- |
| December | Mon 1 Dec 2026 | Approved in November, submitted at 07:00. | Kept |
| January | Thu 1 Jan 2027 | Bank holiday: moved to Fri 2 Jan. | Changed |
| February | Mon 1 Feb 2027 | Dana skipped this one; the rest stay. | Dropped |
| March | Mon 1 Mar 2027 | The amount was raised to $6,450: a new approval was needed. | Changed |

# Decisions

| # | Question | Decision | Blocks | Until answered | Status |
| --- | --- | --- | --- | --- | --- |
| Q1 | Does a repeating payment need approval once, or every month? | Proposed: once for the series, again only when amount, account or recipient changes. | The approval hand-over for repeats. | Every occurrence is approved separately. | Open |
| Q2 | What happens when funds are short after the 12:00 retry? | Proposed: skip the payment and tell the initiator and the Admin. | The Skipped state. | Skip and tell the initiator. | Open |

| # | Area | Question | Decision | Not chosen | Status |
| --- | --- | --- | --- | --- | --- |
| D1 | Timing | When is a scheduled payment submitted? | 07:00 Eastern on the send date, by one daily run. | Submitting the evening before. | Decided |
| D2 | Timing | What about weekends and bank holidays? | The send date moves to the next business day, and the list shows the moved date. | Moving it earlier. | Decided |
| D3 | Approval | When is approval requested? | When scheduling, so approvers have days to decide. | On the send date. | Decided |
| D4 | Editing | Until when can a scheduled payment change? | Until 07:00 Eastern on its send date. | Until the ACH cut-off. | Decided |
| D5 | Limits | How far ahead can a payment be scheduled? | Up to 365 days. | No limit. | Decided |
| D6 | Permissions | Whose permission counts on the send date? | The initiator's, checked again by the daily run. If it was removed, the payment is cancelled. | Checking only when scheduling. | Decided |

# Requirements

| Area | # | Requirement | Accepted when |
| --- | --- | --- | --- |
| Scheduling | R1 | Send dates are in range | A date today, or more than 365 days ahead, is rejected. |
| Scheduling | R2 | Weekend dates move forward | A Saturday send date is shown and submitted as the following Monday. |
| Scheduling | R3 | Monthly repeats keep their day | A repeat on the 31st sends on the last day of shorter months. |
| Scheduling | R4 | One occurrence can be skipped | Skipping February leaves January and March scheduled. |
| Approval | R5 | Approval is requested when scheduling | Scheduling a $12,000 payment under a $10,000 policy opens a request at once. |
| Approval | R6 | Unapproved payments move day by day | An unapproved payment is not submitted and moves to the next business day. |
| Approval | R7 | Changes need approval again | Raising the amount of an approved scheduled payment opens a new request. |
| Daily run | R8 | Submission at 07:00 Eastern | A payment due today is submitted by the 07:00 run and not before. |
| Daily run | R9 | One retry at 12:00 | A payment short of funds at 07:00 is tried again at 12:00. |
| Daily run | R10 | Permission is checked again | A payment whose initiator lost the permission is cancelled, not sent. |
| Daily run | R11 | Nothing is sent twice | Running the daily run twice on the same day submits each payment once. |
| Notifications | R12 | Reminder the day before | The initiator gets one reminder at 13:00 Eastern the business day before. |
| Notifications | R13 | Short balance is flagged | The reminder's subject says "balance looks short" when available funds are below the amount. |

# Use Cases

## Schedule rent to repeat monthly

Changed · `/business/bill-pay/$billId/pay`

````stepper
## Choose when
On the Harbor Lofts bill, Dana picks **Pay on a date** and chooses Monday 1 December. **Pay now** is still the default.

## Repeat it
She ticks **Repeat monthly** and sets **Until 1 June 2027**. The form says "7 payments of $6,200".

## Review
The review lists the first three dates. At $6,200 the payment is under the $10,000 approval amount, so it says "No approval needed".

## Confirm
The bill moves to the Scheduled tab with "Next: Mon 1 Dec · 7 payments left".

```mermaid
%% template: steps
flowchart LR
  A["1. Schedule: Dana confirms the series"]:::new
  B["2. Submit: 07:00 on 1 December"]:::new
  C["3. Repeat: the next one is due 1 January"]:::new
  A --> B --> C
```
````

## See everything that is coming

New · `/business/bill-pay/scheduled`

- One row per upcoming payment: date, supplier, amount, funding account and status.
- Moved dates show both: "Fri 2 Jan (moved from Thu 1 Jan, bank holiday)".
- Filters for Waiting for approval and Repeating.

<details>
<summary>A payment that was skipped</summary>

The row is red with "Skipped · not enough in Operating at 07:00 and 12:00" and a **Pay now** button.

</details>

<!-- implementation -->

# Architecture

## A schedule table and one daily run

Proposed. Scheduling stores a row; a daily run turns due rows into ordinary bill payments through the existing `pay_bill` use case, so approvals and execution see nothing new.

```mermaid
%% template: system
flowchart LR
  subgraph web["Web app"]
    PayForm["Pay bill form · bill-pay/pay"]:::changed
    List["Scheduled tab · bill-pay/scheduled"]:::new
  end
  subgraph api["API · modules/bill_pay"]
    SchedUC["Schedule use cases · create, edit"]:::new
    Runner["Daily run · 07:00 and 12:00"]:::new
    Reminder["Reminder job · 13:00"]:::new
    PayBill["pay_bill use case"]:::changed
  end
  Approvals["Payment approvals"]:::separate
  BA["BusinessAccess · require"]:::separate
  Exec["Bill payment execution"]:::unchanged
  Holidays["Bank calendar · core/calendar"]:::unchanged
  DB[("Schedule table · bill_payment_schedule")]:::new

  PayForm -->|"schedule"| SchedUC
  List -->|"list, edit, skip"| SchedUC
  SchedUC -->|"require on account"| BA
  SchedUC -->|"open request"| Approvals
  SchedUC -->|"write"| DB
  Runner -->|"due today"| DB
  Runner -->|"next business day"| Holidays
  Runner -->|"submit"| PayBill
  PayBill --> Exec
  Reminder -->|"due tomorrow"| DB
```

## What changes where

| Area | Where | What changes | Kind |
| --- | --- | --- | --- |
| Backend | `modules/bill_pay/application/schedule_*.ts` | Create, edit, skip and cancel a schedule. | New |
| Backend | `workflows/scheduled_bill_payments` | The daily run and the 12:00 retry. | New |
| Backend | `modules/bill_pay/application/pay_bill.ts` | Accepts an existing approval from the schedule. | Changed |
| Backend | `core/calendar` | Federal Reserve holidays, already used by ACH. | Unchanged |
| Frontend | `pages/bill-pay/pay` | Pay on a date and Repeat monthly. | Changed |
| Frontend | `pages/bill-pay/scheduled` | The Scheduled tab. | New |

# Data

```mermaid
erDiagram
  bills ||--o{ bill_payment_schedule : "paid by"
  bill_payment_schedule ||--o{ bill_payments : creates
  bill_payment_schedule }o--o| approval_request : "approved by"
  bills {
    uuid id PK
    uuid recipient_id FK
    bigint amount_cents
    date due_date
  }
  bill_payment_schedule {
    uuid id PK
    uuid bill_id FK
    uuid funding_account_id FK
    uuid initiator_id FK
    bigint amount_cents
    date next_send_date
    int day_of_month "null when not repeating"
    date repeat_until
    enum status
  }
  bill_payments {
    uuid id PK
    uuid schedule_id FK "new"
    date send_date "new"
  }
  approval_request {
    uuid id PK
    enum status
  }
  class bill_payment_schedule new
  class bill_payments changed
  class bills unchanged
  class approval_request separate
```

## Rules

- **One payment per day per schedule:** a unique index on `bill_payments (schedule_id, send_date)` makes the daily run safe to repeat.
- **The schedule owns the next date:** after each submission, `next_send_date` moves to the next month's business day.
- **Amounts are fixed:** a schedule stores its own amount; editing the bill does not change it.

# Behaviour

## The daily run submits a due payment

```mermaid
sequenceDiagram
  autonumber
  box New in this feature
    participant R as Daily run
    participant S as Schedule table
  end
  box Separate
    participant BA as BusinessAccess
  end
  box Changed by this feature
    participant PB as pay_bill
  end
  box Unchanged
    participant EX as Bill execution
  end
  R->>S: Schedules due today, approved, not yet paid
  loop Each due schedule
    R->>BA: require(initiator, initiateBillPayment, account)
    BA-->>R: Allowed
    R->>PB: Pay with schedule_id and send_date
    alt Funds available
      PB->>EX: Start execution
      R->>S: Move next_send_date to next month
    else Funds short
      R->>S: Mark for the 12:00 retry
    end
  end
```

## Refused: the initiator lost the permission

```mermaid
sequenceDiagram
  autonumber
  box New in this feature
    participant R as Daily run
    participant S as Schedule table
  end
  box Separate
    participant BA as BusinessAccess
  end
  R->>BA: require(initiator, initiateBillPayment, account)
  BA-->>R: Denied
  R->>S: Cancel the schedule
  Note over R: The initiator and the Admin are told (D6)
```

# Edge Cases

| Case | Result | What happens |
| --- | --- | --- |
| The send date is a bank holiday | Changed | It moves to the next business day and the list shows both dates. |
| The daily run runs twice | Kept | The unique index stops a second payment for the same day. |
| The funding account is closed before the date | Rejected | The schedule is cancelled and the initiator told. |
| The bill is voided | Dropped | Every future occurrence is cancelled. |
| The initiator leaves the business | Denied | The daily run's permission check fails; the schedule is cancelled (D6). |

# Security

- **Checked twice:** permission is checked when scheduling and again by the daily run (D6).
- **No new way around approvals:** the daily run calls `pay_bill`, which calls approvals; it never starts execution itself.
- **Audited:** scheduling, editing, skipping and every daily-run outcome write audit events.

<!-- instructions -->

# Read first

Builds on [Payment approvals](/specs/payment-approvals) and [Permissioning](/specs/permissioning). Spec state: **changes requested**; read the open comment threads before changing anything.

# Settled rules

- Submit at 07:00 Eastern on the send date (D1); weekends and holidays move forward (D2).
- Request approval when scheduling (D3). Edits allowed until 07:00 on the send date (D4).
- Up to 365 days ahead (D5). Re-check the initiator's permission in the daily run (D6).

# Data changes

Create `bill_payment_schedule`. Add `schedule_id` and `send_date` to `bill_payments`, with a unique index on both.

# Delivery order

- [x] Bank calendar available in `core/calendar`
- [ ] Schedule table and use cases
- [ ] Daily run and retry
- [ ] Reminder job
- [ ] Pay form and Scheduled tab

# Acceptance tests

1. A send date today, or more than 365 days ahead, is rejected.
2. A Saturday send date is submitted on the following Monday.
3. A repeat on the 31st sends on the last day of shorter months.
4. Skipping one occurrence leaves the others scheduled.
5. Scheduling a $12,000 payment under a $10,000 policy opens an approval request at once.
6. An unapproved payment is not submitted and moves to the next business day.
7. Raising the amount of an approved scheduled payment opens a new request.
8. A payment due today is submitted by the 07:00 run and not before.
9. A payment short of funds at 07:00 is retried at 12:00.
10. A payment whose initiator lost the permission is cancelled, not sent.
11. Running the daily run twice on one day submits each payment once.
12. The initiator gets one reminder at 13:00 Eastern the business day before.
13. The reminder's subject says "balance looks short" when funds are below the amount.

# Open questions

- **Q1** (approve a series once): approve every occurrence separately until answered.
- **Q2** (short after retry): skip and tell the initiator.
