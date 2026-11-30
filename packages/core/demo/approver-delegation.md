---
title: Approver delegation
summary: An approver on leave hands their approvals to a colleague for a set period.
parent: payment-approvals
---

# Summary

## What it does

Before going on leave, an approver names a colleague who approves in their place from a start date to an end date. Requests that would have gone to them go to the delegate as well, marked "on behalf of".

```mermaid
%% labels: always
flowchart LR
  Away["Approver · away on leave"]:::unchanged
  Del["Delegation · dates and a delegate"]:::new
  Mate["Delegate · approves on their behalf"]:::new
  Req["Approval request · lists both"]:::changed
  Away -->|"sets up"| Del
  Del -->|"names"| Mate
  Mate -->|"decides on"| Req
```

## Why

| | Today | Proposed |
| --- | --- | --- |
| Priya is away for two weeks | Payroll wires wait 7 days and expire. | Sam approves them on Priya's behalf. |
| Covering in an emergency | The Admin changes Sam's role, then forgets to change it back. | The delegation ends on its own on the end date. |

## Expected outcomes

- **No expired requests during holidays:** requests keep moving while an approver is away.
- **No permanent role changes for a temporary need:** delegation ends by itself.

## Not in this spec

- **Delegating initiating:** only approving can be delegated.
- **Chains:** a delegate cannot delegate further.

# Behaviour

## What people can do

1. **Delegate:** an approver picks a colleague and a date range of up to 30 days.
2. **Approve on behalf:** the delegate sees the request with "on behalf of Priya Shah".
3. **End early:** the approver or the Admin ends the delegation at any time.

## Who can be a delegate

| Delegate | On Operating | On Payroll | Why |
| --- | --- | --- | --- |
| Sam, Approver on Payroll | Denied | Allowed | A delegate approves only where both the approver and the delegate could view the account. |
| Alex, Payments operator | Denied | Denied | Proposed: a delegate must already hold Approve payments somewhere (Q1). |

# Decisions

| # | Question | Decision | Blocks | Until answered | Status |
| --- | --- | --- | --- | --- | --- |
| Q1 | Must a delegate already be an approver? | Proposed: yes, on at least one account. Finance leads in 3 of 5 interviews wanted to delegate to a deputy who is not an approver. | Who appears in the delegate picker. | Only existing approvers can be picked. | Open |
| Q2 | Can a delegate approve a payment they started themselves? | Proposed: no, the initiator rule from Payment approvals still applies. | The approval check for delegated requests. | Never. | Open |
| Q3 | Does the Admin need to confirm a delegation? | Undecided. Two partners want a confirmation; it slows the common case. | The delegation flow. | No confirmation. | Open |

| # | Area | Question | Decision | Not chosen | Status |
| --- | --- | --- | --- | --- | --- |
| D1 | Limits | How long can a delegation last? | Up to 30 days, renewable. | Open-ended delegations. | Decided |
| D2 | Limits | Can a delegate delegate further? | No. | Chains of delegation. | Decided |
