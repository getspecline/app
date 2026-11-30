---
title: Competitor approval flows
type: research
summary: How four business banking products handle payment approvals, and what we take from each.
parent: payment-approvals
---

# Summary

## What we found

All four products we tried require approval above an amount, and three of them let one person both start and approve a payment if they hold both roles. Only one supports two approvers, and only one sends approvers a push notification they can act on from the lock screen.

- **Self-approval is a gap:** three of four allow it by default. We block it (Payment approvals, D2) and can say so in sales.
- **Tiers are table stakes above 50 people:** the two products that sell to larger teams both have amount tiers.
- **Mobile approval decides speed:** median time to approve was 11 minutes with push, 3 hours 40 minutes with email only.
- **Still unknown:** how often customers actually use two approvers; none would share numbers.

```mermaid
%% labels: always
flowchart LR
  L["Ledgerline · one amount"]:::unchanged
  H["Harbor Business · tiers"]:::unchanged
  Q["Quill Treasury · two approvers"]:::unchanged
  F["Fennel · per account"]:::unchanged
  Us["Our plan · tiers, two approvers"]:::new
  L -->|"same baseline"| Us
  H -->|"tiers from"| Us
  Q -->|"two approvers from"| Us
  F -->|"account filter from"| Us
```

# Approval rules

## Conclusion

Tiers by amount are common; tiers by account are rare; payment-type rules exist only at Quill. We cover all three in [Approval thresholds](/specs/approval-thresholds).

| Product | Rules | By amount | By account | By payment type | Approvers per payment |
| --- | --- | --- | --- | --- | --- |
| Ledgerline | One | Yes | No | No | 1 |
| Harbor Business | Up to 5 | Yes | No | No | 1 |
| Quill Treasury | Unlimited | Yes | Yes | Yes | 1 or 2 |
| Fennel | One per account | Yes | Yes | No | 1 |

# Self-approval

## Conclusion

Only Quill blocks self-approval by default. Ledgerline and Harbor allow it whenever the initiator also holds the approver role, which in small teams is almost always.

| Product | Initiator can approve | Admin exempt | Notes |
| --- | --- | --- | --- |
| Ledgerline | Allowed | Yes | No setting to change it. |
| Harbor Business | Allowed | No | Can be switched off per business. |
| Quill Treasury | Denied | Optional | Off by default for the Admin too. |
| Fennel | Allowed | Yes | Shows a warning badge only. |

# Approving on mobile

## Conclusion

Push notifications with an Approve action cut time to approve by an order of magnitude in our timed trials.

```mermaid
%% template: steps
flowchart LR
  A["1. Send: a $15,000 test payment"]:::unchanged
  B["2. Notify: email or push to the approver"]:::unchanged
  C["3. Open: the approver opens the request"]:::unchanged
  D["4. Approve: with a passkey or code"]:::unchanged
  A --> B --> C --> D
```

| Product | Channel | Trials | Median time to approve |
| --- | --- | --- | --- |
| Ledgerline | Email | 6 | 3 h 40 min |
| Harbor Business | Push, opens the app | 6 | 24 min |
| Quill Treasury | Push with Approve action | 6 | 11 min |
| Fennel | Email and SMS link | 6 | 1 h 05 min |

<details>
<summary>How we timed it</summary>

Six payments per product, sent between 09:00 and 16:00 Eastern on weekdays from 3 to 14 November 2026. The approver was a colleague who did not know when payments would arrive. Time runs from Send to the approval showing on the initiator's screen.

</details>

# Decisions

| # | Question | Decision | Blocks | Until answered | Status |
| --- | --- | --- | --- | --- | --- |
| Q1 | Do we build a push Approve action in the first release? | Proposed: yes, it is the biggest speed difference we measured. | Mobile scope of Payment approvals. | Email and in-app only. | Open |
| Q2 | Do we market "no self-approval" as a differentiator? | Undecided; marketing to weigh in. | Launch messaging. | Not mentioned. | Open |

# Sources

| Source | Checked | Supports |
| --- | --- | --- |
| Trial workspaces in all four products, set up by the research team | 3 to 14 Nov 2026 | Rules, self-approval and timing tables. |
| Ledgerline and Harbor help centres, approvals articles | 12 Nov 2026 | Rule limits and the admin exemption. |
| Sales call notes with two Quill customers | 18 Nov 2026 | Two-approver usage, anecdotal only. |
| [Finance team interviews](/specs/finance-team-interviews) | 20 Nov 2026 | Why self-approval matters to finance leads. |
