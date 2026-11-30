---
title: Same-day ACH by default
summary: Send every ACH payment same-day unless the person picks standard.
parent: payments
---

# Summary

## What it does

Every ACH payment submitted before the 14:00 Eastern cut-off would go out same-day, and we would absorb the network fee. Standard ACH stays available as an option.

## Why

| | Today | Proposed |
| --- | --- | --- |
| Default speed | Standard: arrives in 1 to 2 business days. | Same-day before 14:00 Eastern. |
| Fee to the business | $0 standard, $5 same-day. | $0 for both. |
| Cost to us | $0.06 per standard payment. | $0.18 per same-day payment, about $41,000 a month at today's volume. |

## Expected outcomes

- **Faster supplier payments:** most payments arrive the day they are sent.
- **One less choice:** people stop picking a speed on every payment.

# Behaviour

## What changes for people

1. **Send ACH:** the speed picker defaults to **Same day** before 14:00 Eastern and to **Standard** after.
2. **Choose standard:** anyone can still pick Standard, for example for payroll that is due later.

```mermaid
%% template: steps
flowchart LR
  A["1. Submit: before 14:00 Eastern"]:::changed
  B["2. Send: same-day window, no fee"]:::changed
  C["3. Settle: the same business day"]:::unchanged
  A --> B --> C
```

# Decisions

| # | Area | Question | Decision | Not chosen | Status |
| --- | --- | --- | --- | --- | --- |
| D1 | Pricing | Who pays the same-day fee? | We would. | Passing it on. | Decided |
| D2 | Limits | What about payments over the $1,000,000 same-day limit? | They fall back to standard with a note. | | Decided |
