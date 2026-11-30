---
title: Payments
summary: How a business moves money out of its accounts, and the specs that shape each step.
---

# Summary

## What this area covers

Everything between "someone wants to pay" and "the money left the account": who may start a payment, whether it needs a second pair of eyes, when it is sent, and who it is sent to. Each feature has its own spec under this one.

```mermaid
%% labels: always
flowchart LR
  Perm["Permissioning · who may do what"]:::unchanged
  Pay["Payment · bill, ACH, wire, USDC"]:::unchanged
  Appr["Payment approvals · second pair of eyes"]:::new
  Sched["Scheduled bill payments · pay on a date"]:::new
  Payee["Payee verification · right recipient"]:::new
  Exec["Execution · leaves the account"]:::unchanged
  Perm -->|"allows starting"| Pay
  Payee -->|"checks the recipient of"| Pay
  Sched -->|"sends on its date"| Pay
  Pay -->|"may wait for"| Appr
  Appr -->|"releases to"| Exec
```

## Why now

Finance leads told us the same thing in eleven of twelve interviews: they do not trust the app to stop a mistake, so they keep a spreadsheet and a Slack channel next to it (see [Finance team interviews](/specs/finance-team-interviews)).

| | Today | After this area ships |
| --- | --- | --- |
| Who can pay | Every member can pay from every account. | Each person pays only from the accounts their roles cover ([Permissioning](/specs/permissioning)). |
| Large payments | Sent as soon as someone presses Pay. | Wait for an approver above the business's threshold. |
| Paying on a date | People set a calendar reminder and pay by hand. | A bill payment is scheduled once and sent on its date. |
| Wrong recipient | Found out when the supplier chases the invoice. | The name on the receiving account is checked before the first payment. |

## Expected outcomes

- **Fewer mistakes leave the building:** every payment above the threshold is seen by a second person.
- **No side spreadsheets:** approvals, schedules and recipient checks live in the app, with an audit trail.
- **Nothing slower for small payments:** payments under the threshold to known recipients go out as fast as today.

## Not in this area

- **Card spend:** card controls are owned by the Cards area.
- **Incoming money:** invoicing and receiving details are owned by the Receivables area.
- **Fraud scoring:** transaction monitoring stays with the Risk team and runs after every check here.

# Decisions

| # | Area | Question | Decision | Not chosen | Status |
| --- | --- | --- | --- | --- | --- |
| D1 | Order of work | Which feature ships first? | Payment approvals, because Scheduled bill payments and Payee verification both hand payments to it. | Scheduled bill payments first. | Decided |
| D2 | Order of work | Does any payment feature wait for Permissioning? | Yes. Approvals reads who may approve from Permissioning's `BusinessAccess`; nothing here ships before it. | Building approvals on today's all-or-nothing roles. | Decided |
| D3 | Boundaries | Who owns the payment execution workflow? | The Money movement team. Features here hand payments to it and never change it. | | Decided |
