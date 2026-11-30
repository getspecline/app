---
title: Finance team interviews
type: research
summary: What twelve finance leads told us about paying suppliers, approving payments and trusting the app.
parent: payments
---

# Summary

## What we learned

Finance leads do not trust any banking app to stop a mistake, so each one runs a parallel process in spreadsheets and chat. The work they want from us is to replace that process, not to speed up the payment itself.

- **Approval happens outside the app:** 11 of 12 ask for approval in Slack, Teams or by email before pressing Send.
- **Calendar reminders drive payments:** 9 of 12 pay recurring suppliers from a calendar reminder.
- **Fraud fear is specific:** 7 of 12 named "changed bank details" emails as their top worry; 2 had lost money to one.
- **Speed is not the problem:** only 2 of 12 mentioned how long a payment takes to arrive.
- **Still unknown:** whether teams under 10 people want approvals at all; our sample had only two.

# Who we spoke to

## Twelve finance leads at existing customers

| # | Role | Team size | Industry | Payments a month |
| --- | --- | --- | --- | --- |
| P1 | Head of Finance | 85 | Wholesale | 420 |
| P2 | Controller | 140 | Logistics | 900 |
| P3 | Office manager | 8 | Architecture | 35 |
| P4 | Finance manager | 55 | Software | 160 |
| P5 | CFO | 210 | Manufacturing | 1,300 |
| P6 | Bookkeeper, outsourced | 12 | Restaurants | 120 |
| P7 | Finance lead | 30 | E-commerce | 240 |
| P8 | Controller | 95 | Healthcare clinics | 380 |
| P9 | Founder | 6 | Design studio | 20 |
| P10 | Head of Finance | 60 | Construction | 310 |
| P11 | Finance manager | 120 | Hospitality | 700 |
| P12 | AP specialist | 300 | Retail | 2,100 |

Sessions were 45 minutes over video, 4 to 19 November 2026, with screen sharing of their real payment process where they agreed.

# How payments get approved today

## Conclusion

Every larger team has an approval step; none of them has it in the bank. It lives in chat, so there is no record tied to the payment.

```mermaid
%% template: steps
flowchart LR
  A["1. Receive: invoice arrives by email"]:::unchanged
  B["2. Log: a row in the AP spreadsheet"]:::unchanged
  C["3. Ask: a message in the finance channel"]:::unchanged
  D["4. Approve: a thumbs-up emoji"]:::unchanged
  E["5. Pay: someone presses Send in the bank"]:::unchanged
  F["6. Record: screenshot saved to a drive"]:::unchanged
  A --> B --> C --> D --> E --> F
```

| Step | Who does it | Where it lives | What goes wrong |
| --- | --- | --- | --- |
| Receive | AP or office manager | Shared inbox | Fake "new bank details" emails arrive here. |
| Ask and approve | Finance lead | Slack or Teams | The emoji is not tied to the amount that is finally sent. |
| Pay | Whoever has the bank login | The bank | The person who asked is often the person who pays. |
| Record | Whoever remembers | A shared drive | Auditors ask for it a year later and it is missing. |

# Themes

## Conclusion

Four themes came up in at least half of the sessions. Each maps to one spec in this area.

- **Approval with a record:** "I need to show the auditor who said yes to that wire, not a screenshot of an emoji." (P2) → [Payment approvals](/specs/payment-approvals)
- **Paying on a date:** "Rent is the same every month and I still type it in every month." (P7) → [Scheduled bill payments](/specs/scheduled-bill-payments)
- **Knowing who you pay:** "The email looked exactly like our supplier's. The account was in someone else's name." (P10) → [Payee verification](/specs/payee-verification)
- **Not everyone sees everything:** "Our bookkeeper can see payroll. She shouldn't." (P8) → [Permissioning](/specs/permissioning)

| Theme | Sessions | Strongest in |
| --- | --- | --- |
| Approval with a record | 11 of 12 | Teams over 50 people |
| Paying on a date | 9 of 12 | Every size |
| Knowing who you pay | 7 of 12 | Wholesale, construction |
| Not everyone sees everything | 6 of 12 | Healthcare, retail |

# Decisions

| # | Question | Decision | Blocks | Until answered | Status |
| --- | --- | --- | --- | --- | --- |
| Q1 | Do we interview more teams under 10 people before switching approvals on by default? | Proposed: six more sessions in December. | Whether approvals are on for new small businesses. | Approvals stay off by default. | Open |

# Sources

| Source | Checked | Supports |
| --- | --- | --- |
| Twelve session recordings and notes in the research drive, P1 to P12 | 4 to 19 Nov 2026 | Every count and quote here. |
| Affinity map from the synthesis workshop | 21 Nov 2026 | The four themes and their counts. |
| [Competitor approval flows](/specs/competitor-approval-flows) | 20 Nov 2026 | How other products answer the same needs. |
