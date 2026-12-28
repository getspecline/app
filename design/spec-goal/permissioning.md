---
title: Permissioning
type: spec
summary: Give each teammate specific actions on specific accounts while keeping approval policy independent.
---

# Permissioning

A business owner can give a teammate permission to pay bills from Operating while keeping Payroll read-only. The same person can hold several roles without mixing their account limits.

| Access | Today | Proposed |
| --- | --- | --- |
| Roles | One role with full access | Several roles with explicit actions |
| Accounts | Every account | All current and future accounts or a fixed selection per role |
| Admin | Default on invites and for members without a role | First member only |

**Start with bill pay.** Check access before contacting a provider. The approval policy still decides whether a payment needs review and who can release it.

Source: Permissioning, approved revision 3. This rewrite is a separate proposal. Four implementation questions remain open.

## What stays outside this release

Scope

Bank and platform staff keep their existing access. Ownership transfers are deferred. Approval thresholds, exemptions, counts, self-approval, pending payments and execution belong to approvals. Even the owner's approval exemption remains a policy question.

Use the current execution path until Q3 is resolved. Integrate bill pay only after the asynchronous payment refactor.

# Can Alex pay from Payroll?

Alex Morgan prepares payments from Operating and Tax reserve. On Payroll, Alex keeps the books. An assignment connects a role to accounts. Both the action and the account must match **the same assignment**.

## Compare every action

3 accounts

| Alex wants to… | Operating | Tax reserve | Payroll | Why |
| --- | --- | --- | --- | --- |
| View the account and its transactions | Allowed | Allowed | Allowed | Both roles include viewing accounts. |
| Pay a bill from the account | Allowed | Allowed | Denied | Initiate bill payments comes with Payments operator, which does not cover Payroll. |
| Send an ACH payment | Allowed | Allowed | Denied | The same: the permission is on Operating and Tax reserve only. |
| Send a wire | Denied | Denied | Denied | Neither role has Initiate domestic wires. Each payment type is separate. |
| Approve a payment | Denied | Denied | Denied | Neither role has Approve payments. |
| Rename the account | Denied | Denied | Denied | Neither role has Open and rename accounts, so the rename pencil is hidden. |

## What Alex sees when an action is unavailable

D9 · D19

On Payroll, Alex can see transactions and deposit money. Disable Transfer and keep its explanation reachable by keyboard. Hide the rename pencil. Leave the Access panel alone and show no warning banner.

Without view permission, omit the account from pickers, totals and lists. A direct link returns “Account not found”, exactly like an unknown ID. If no account is visible, keep the app shell and show an empty Accounts page instead of prompting Alex to open one.

# From invitation to first payment

Follow the owner through Team, Roles and an invitation, then switch to the member’s view. These 14 proposed screens use illustrative Northwind Trading data on the banking app at `3649c88f6`. The source captures come from `apps/web-247-banking` and were referenced under `assets/`. The prototype saves nothing. Bills and invoices remain business-wide pending Q1 and Q2.

## Find a teammate’s access

3 screens

At `/business/users`, show all roles and either “All accounts”, an account name or a count. Only the owner carries Admin. Open Roles to compare permission counts. With `team.view`, both pages are read-only. Without it, hide User management.

![Team page listing four people with their roles, accounts and status](../spec-v2/files/72f29d82-9db2-4911-9355-05009e620a45 "Proposed · Team members · desktop")

![Mobile team list with roles and accounts under each person](../spec-v2/files/e34e2d67-b309-456f-af19-b33b5f12776f "Proposed · Team members · mobile")

![Roles tab listing Admin, Payments operator, Approver and Bookkeeper with permission counts and members](../spec-v2/files/7dfe66cf-7c28-4996-bc4f-fe7bb17e8ff2 "Proposed · /business/users/roles · desktop")

## Create a role and review its impact

4 screens

At `/business/users/roles/$roleId`, group switches by area. Show enabled counts and scope. Empty groups start closed. Allow several open groups. Keep Review and Reset disabled until something changes. Review lists affected people and both added and removed permissions. A saved change applies on the next request. Admin stays locked.

![Payments operator role page with collapsible permission sections; Invoicing and Team are closed](../spec-v2/files/8da818cf-32f6-4108-99c6-f160d8c8742e "Proposed · role permissions · desktop")

![Mobile role page with collapsible permission sections](../spec-v2/files/d9466207-393f-40fd-8782-fb515b7ee19f "Proposed · role permissions · mobile")

![Dialog listing the added permission and the affected person](../spec-v2/files/13e1c3d4-a84c-4255-a29d-9d8dfaad7c68 "Proposed · review dialog · desktop")

![Admin role page with every permission on and disabled](../spec-v2/files/0dcdc6a2-dcdf-44b9-87ff-5d889941cf13 "Proposed · /business/users/roles/admin · desktop")

## Assign a role or send an invitation

4 screens

At `/business/users/$id`, use one box per assignment. Choose a role, then all current and future accounts or a checklist of specific bank and linked accounts. Show granted actions inside each box. The owner’s page is read-only. Use the same editor at `/business/users/create` for invitations with no default role. Nothing starts until acceptance.

![Member page for Alex Morgan with two role boxes, each showing the role, the accounts choice and what the role allows](../spec-v2/files/3c232b0e-1836-4d99-b5ed-a2b674c3fc02 "Proposed · member access · desktop")

![Mobile member page with role boxes](../spec-v2/files/f52ca945-6379-47c7-bd0b-ae49e2e10a53 "Proposed · member access · mobile")

![Owner page showing Admin on all accounts with a note that it cannot be changed](../spec-v2/files/18989bc9-3c5c-4c78-9d1e-15a9b10d38bc "Proposed · /business/users/$id for the owner · desktop")

![Invite team member form with name, email and one role box](../spec-v2/files/97b79f4e-d2bb-4c6e-bc97-961ab3ba0d37 "Proposed · /business/users/create · desktop")

## Explain a restriction without exposing an account

3 screens

At `/business/accounts/$id`, keep primary actions discoverable with a disabled state and a focusable explanation. Omit secondary actions. When the account itself is hidden, use the normal missing-account page.

![Payroll account page with the Transfer button disabled and a tooltip saying the person has no permission to move money from this account](../spec-v2/files/cfedf94c-7b61-492b-9885-9f70e2cb2844 "Proposed · account without payment permission · desktop")

![Mobile account page with the Transfer button disabled](../spec-v2/files/96eb8335-73fc-4676-aed2-4452b80844bd "Proposed · account without payment permission · mobile")

![Account not found message with a back to accounts button](../spec-v2/files/a08292f3-e4ce-4a9c-9ca5-b84b14d91955 "Proposed · direct link to a hidden account · desktop")

# What a role grants

The catalog has **20 permissions in six groups**. Pick a role to see its starting keys. The owner may rename, edit or remove these three templates. Changes to a template never update existing businesses. Admin is locked and automatically includes future catalog keys. New keys start off for every existing custom role.

## Payments operator

Starter role

Prepares payments and transfers for approval.

`account.view`, `payment.initiateAch`, `payment.initiateBillPayment`, `payment.initiateInternalTransfer`, `recipient.view`, `recipient.manage`, `bill.view`

## Approver

Starter role

Reviews and approves payments that others prepare.

`account.view`, `payment.approve`, `recipient.view`, `bill.view`

## Bookkeeper

Starter role

Keeps bills and invoices up to date without moving money.

`account.view`, `recipient.view`, `bill.view`, `bill.manage`, `invoice.view`, `invoice.manage`

## Accounts

Account · 4 keys

**View accounts, balances and transactions** · `account.view`

View accounts, balances, receiving details and transactions.

**View linked-account balances** · `linkedAccount.view`

View, refresh and inspect linked-account balances and deposit addresses. Replaces `linkedAccount.viewOwn`.

**Open and rename accounts** · `account.manage`

Open accounts, view openings and rename accounts.

**Connect and disconnect linked accounts** · `linkedAccount.manage`

Connect, manage consent for and disconnect linked accounts. Replaces `linkedAccount.connect`, `linkedAccount.manageOwn`.

## Payments

Account · 7 keys

**Initiate ACH payments** · `payment.initiateAch`

Initiate ACH payments.

**Initiate domestic wires** · `payment.initiateWire`

Initiate domestic wires.

**Initiate USDC payments** · `payment.initiateUsdc`

Initiate USDC payments.

**Initiate bill payments** · `payment.initiateBillPayment`

Initiate bill payments.

**Initiate internal transfers** · `payment.initiateInternalTransfer`

Initiate internal transfers.

**Initiate transfers from linked accounts** · `payment.initiateLinkedTransfer`

Initiate transfers from linked accounts.

**Approve payments** · `payment.approve`

Approve payments.

## Recipients

Business · 3 keys

**View recipients and payment methods** · `recipient.view`

View recipients and payment methods.

**Create and archive recipients** · `recipient.manage`

Create and archive recipients.

**Add and edit payment methods** · `paymentMethod.manage`

Add, rename, archive and restore payment methods.

## Bills

Business · 2 keys

**View bills** · `bill.view`

View bills.

**Create and void bills** · `bill.manage`

Create, open and void bills.

## Invoicing

Business · 3 keys

**View invoices, customers and items** · `invoice.view`

View invoices, customers, items and settings. Replaces `invoice.viewOwn`, `invoiceCustomer.viewOwn`, `invoiceCatalogItem.viewOwn`, `invoiceSettings.viewOwn`.

**Create, mark paid and cancel invoices** · `invoice.manage`

Create, mark paid and cancel invoices. Replaces `invoice.create`, `invoice.markPaid`, `invoice.void`, `invoiceCustomer.create`.

**Edit items and invoice settings** · `invoiceSettings.manage`

Create, edit and delete items; edit branding, numbering, defaults and memo. Replaces `invoiceCatalogItem.manageOwn`, `invoiceSettings.manageOwn`.

## User management

Business · 1 keys

**View team members and roles** · `team.view`

View members, assignments and roles. Replaces `organizationUser.view`.

## When no account exists yet

Exceptions

Opening an account requires `account.manage` on an all-accounts assignment. Connecting a linked account requires `linkedAccount.manage` on the same kind of scope. For an internal transfer, check the source and require visibility of the destination.

Initiation is separate for each payment type. Approval implies none of them. Managing bills never grants permission to pay one. Keep `organizationUser.create`, `organizationUser.update`, role administration and `customerIdentification.*` exclusive to Admin.

# Requirements & acceptance

Each requirement carries its original ID and a pass condition. Run one use-case integration test per backend behavior, without handler tests. R32 covers all four screen flows.

## R1 · Keep the action and account together

Access check

Permission to pay from Operating does not extend to Payroll just because both accounts are visible.

**Pass when**

Pay on Operating plus view on Payroll allows a bill payment from Operating and denies one from Payroll.

D3 · D4

## R2 · Check the exact payment type

Access check

**Pass when**

`payment.initiateAch` alone denies a wire, a USDC payment, an internal transfer and a bill payment.

D3 · D4

## R3 · Include future accounts with all

Access check

**Pass when**

An `all` assignment covers an account opened after the assignment was made.

D3 · D4

## R4 · Keep selected accounts fixed

Access check

**Pass when**

A `selected` assignment does not cover an account opened later.

D3 · D4

## R5 · Match the approver to the funding account

Access check

**Pass when**

`payment.approve` on Operating does not allow approving on Payroll.

D3 · D4

## R6 · Grant business actions once

Access check

**Pass when**

Two assignments with the same business-wide permission grant it once; neither needs a matching account.

D3 · D4

## R7 · Cut off disabled members immediately

Access check

**Pass when**

A disabled member is denied everything on the next request.

D5 · D8

## R8 · Reject unknown keys

Access check

**Pass when**

An unknown permission key is denied.

D5 · D8

## R9 · Include new keys for Admin

Access check

**Pass when**

Admin is allowed everything, including a key added after the role was created.

D5 · D8

## R10 · List eligible active approvers

Access check

**Pass when**

`membersWith` returns only active members holding the permission on that account.

D5 · D8

## R11 · Reserve team changes for the owner

Team and roles

**Pass when**

A non-Admin cannot invite, cancel an invite, disable a member, change access or create, edit or delete a role, whatever roles they hold.

D5 · D6

## R12 · Protect the owner’s assignment

Team and roles

**Pass when**

The Admin's assignments cannot be changed, and the Admin cannot be disabled.

D5 · D6

## R13 · Prevent a second Admin

Team and roles

**Pass when**

Nobody can be given the Admin role.

D5 · D6

## R14 · Keep roles assigned to members

Team and roles

**Pass when**

A role that is assigned to a member cannot be deleted.

D11

## R15 · Keep roles on pending invitations

Team and roles

**Pass when**

A role that is on a pending invite cannot be deleted.

D11

## R16 · Require at least one role

Team and roles

**Pass when**

Saving a member with no assignments is rejected.

D3 · D4

## R17 · Require a nonempty selection

Team and roles

**Pass when**

Saving a `selected` assignment with no accounts is rejected.

D3 · D4

## R18 · Reject cross-business accounts

Team and roles

**Pass when**

Selecting an account of another business is rejected.

D3 · D4

## R19 · Apply role edits on the next request

Team and roles

**Pass when**

Removing a permission from a role denies it to its holders on their next request.

D8 · D10

## R20 · Keep pending invitations inactive

Team and roles

**Pass when**

An invite grants nothing before acceptance.

D7

## R21 · Copy assignments at acceptance

Team and roles

**Pass when**

On acceptance the member has exactly the invite's assignments.

D7

## R22 · Record every access change

Team and roles

**Pass when**

Each role and access change writes an audit event with before and after.

D8 · D10

## R23 · Exclude hidden accounts from totals

Accounts and payments

**Pass when**

A hidden account is absent from the account list and from balance totals.

D9 · D19

## R24 · Make hidden and missing accounts indistinguishable

Accounts and payments

**Pass when**

A hidden account returns the same not-found error as a non-existent id.

D9 · D19

## R25 · Separate viewing from renaming

Accounts and payments

**Pass when**

An account the person can view but not manage can be read and cannot be renamed.

D9 · D19

## R26 · Check before calling a provider

Accounts and payments

**Pass when**

`pay_bill` checks the funding account before any provider call.

D14 · Q3

## R27 · Redact hidden funding details

Accounts and payments

**Pass when**

A bill payment from a hidden account is returned without account details.

D9

## R28 · Make the first member Admin

Migration

**Pass when**

The first member of a business becomes Admin on all accounts.

Q4 · D12

## R29 · Seed the three editable roles

Migration

**Pass when**

Each business gets the Admin role and the three starting roles.

Q4 · D12

## R30 · Preserve old roles without grants

Migration

**Pass when**

An existing custom role keeps its name and has no permissions.

Q4 · D12

## R31 · Stop on unexpected Admins

Migration

**Pass when**

The migration fails when a business has extra Admins (until Q4 is answered).

Q4 · D12

## R32 · Exercise keyboard and mobile layouts

Frontend

**Pass when**

The screens in Use Cases are exercised at desktop and 390 px width, with keyboard only, as the Admin, as a member with `team.view`, and as a member without it.

D17 · D18 · D19 · D20

# When a check fails

Deny by default. Check assignment changes under the business lock. Preserve enough detail for the owner to fix invalid input without disclosing hidden accounts to a member.

## A person pays from an account none of their roles cover

Denied

It stops before any provider call; nothing reaches approvals or execution. The person gets the same not-found answer as for an account that does not exist.

## A direct link to an account the person cannot view

Not found

“Account not found”, the same as for a random id. Never “forbidden” for an account.

## A role is saved after someone else changed it

Rejected

The stale edit is rejected and reviewed again. A role edit never widens a member’s accounts.

## An invite is accepted after its role or a selected account went away

Dropped

That entry is dropped. If nothing is left, acceptance fails with a conflict so the Admin can re-invite.

## The member is suspended, removed, banned or from another customer

Denied

Denied on the next request, in the UI and for direct API access.

## A permission key is not in the catalog, or the data cannot be read

Denied

The access check denies.

## Someone deletes a role that a member or a pending invite still holds

Conflict

“Remove this role from everyone before deleting it.”

## A member is saved with no role, or with selected accounts but none ticked

Rejected

The save is rejected.

## A selected account is closed, or a linked account is disconnected

Kept

It stays in the access it was selected for.

## An account is opened later

Kept

“All accounts” includes it. “Selected accounts” does not.

## The migration finds extra Admins

Fails

It fails loudly until Q4 is answered.

# Four unresolved choices

Specline marks revision 3 approved. Its implementation notes still say “Pending”. The following limits apply until the respective owners decide. No answer is inferred from the approval status.

## Q1 · Should bills follow account access?

Open

Undecided. A bill belongs to the business and a recipient; it has no account until someone pays it. Scoping bills would need a “pay from” account on each bill. Paying a bill is checked against the funding account either way.

**Blocks** · Account filtering of bills; a “pay from” column on bills.

**Until decided** · Bills are business-wide; only the payment checks the funding account.

## Q2 · Should invoices follow their destination?

Open

Undecided. Every invoice has a destination account and shows its account and routing numbers, so invoices can follow the selected accounts. Items, customers and settings have no account.

**Blocks** · Account filtering of invoices and of the destination-account picker.

**Until decided** · Invoicing is business-wide.

## Q3 · What may approvals ask for?

Open

Proposed: two read-only lookups. “May this person do X on account Y?” and “Who may approve payments on account Y?” Approvals owns its rules and data, including whether the Admin needs approval at all (our expectation: no). To confirm with the approvals owner.

**Blocks** · The hand-over to approvals in bill pay and the other payment flows.

**Until decided** · The current execution path stays behind the permission check.

## Q4 · How should extra Admins migrate?

Open

Undecided. The merged app lets the owner invite people as Admin, and a member without a role is an Admin. With exactly one Admin, the others need a role when the migration runs.

**Blocks** · The migration.

**Until decided** · The migration fails when it finds an extra Admin.

## Questions to raise if encountered

Follow-up

Ownership transfer, the Home experience for a member with no visible accounts, and whether to ship read-only team access in the first release remain unsettled. Keep the current empty state and flag any change to `team.view`.

# Decisions that guide the build

The decision record takes precedence over generated build notes. Report conflicts before implementation. Each ID below matches the approved record.

## D1 · Limit this feature to business users

Scope and boundary

Business users only. Bank and platform staff keep their current access model.

## D14 · Keep approval policy independent

Scope and boundary

No. The approval rules decide when approval is needed.

## D15 · Let approvals trigger execution

Scope and boundary

The approvals workstream. It reads access from this feature and triggers execution.

## D2 · Start with three editable roles

Roles

Yes. We also create Payments operator, Approver and Bookkeeper for each business; these can be edited, renamed or deleted. Admin is built in and cannot be changed.

## D10 · Keep an audit trail

Roles

No versions. Changes to roles and access go to the audit trail. A new permission we add later is never switched on in existing roles; Admin always has everything.

**Rejected** · Role versions.

## D11 · Protect assignments when resources change

Roles

A role that still has people cannot be deleted. A closed account stays in the access it was selected for.

## D20 · Group switches by product area

Roles

In sections that open and close, one per area.

## D3 · Combine assignments within their own scopes

People and accounts

Several. Each is a role plus the accounts it applies to. Access is everything those add up to.

## D4 · Offer two ways to select accounts

People and accounts

Selected accounts, or all accounts including ones opened later. Linked accounts are in the same picker as bank accounts.

## D17 · Choose accounts inside the role box

People and accounts

One choice per role: “All current and future accounts” or “Specific accounts” with a ticked list. No separate dropdown.

**Rejected** · A separate dropdown.

## D18 · Explain access beside the assignment

People and accounts

In each role box on the person’s page, which lists what that role allows. There is no separate per-account summary.

**Rejected** · A separate per-account summary.

## D5 · Keep one permanent owner

Admin

Exactly one per business: the owner, who is the first user of the business. Admin always covers all accounts and cannot be disabled, removed or given to someone else for now.

**Rejected** · Giving the Admin role to someone else, for now.

## D6 · Reserve administration for the owner

Admin

Only the Admin. The owner invites people and assigns their roles. Inviting, editing roles, changing access and choosing payment approvers are not grantable permissions in this version.

**Rejected** · Grantable permissions for inviting, editing roles, changing access and choosing payment approvers, in this version.

## D7 · Set access before sending the invite

Timing

At invite time. Nothing is granted until they accept.

## D8 · Recheck on every request

Timing

Immediately, on the person’s next action.

## D9 · Treat hidden accounts as missing

What people see

“Account not found”. The account is left out of lists and pickers.

**Rejected** · Answering “forbidden”, which would reveal that the account exists.

## D19 · Disable primary actions and hide secondary ones

What people see

No notice panels. The action is hidden, or disabled with a tooltip saying the person doesn’t have permission.

**Rejected** · Notice panels.

## D12 · Migrate every business together

Rollout and storage

One migration for everyone: the first user of each business gets the Admin role. Existing custom roles start with no permissions. No per-business switch and no fallback to the old model.

**Rejected** · A per-business switch; a fallback to the old model.

## D13 · Represent Admin as a role assignment

Rollout and storage

In new role and assignment tables. The existing `auth_user.role` only marks someone as a business user. The Admin role is assigned through the same tables as every other role; there is no separate owner field.

**Rejected** · A separate owner field.

## D16 · Integrate bill pay first

Rollout and storage

Bill pay, after the payment async refactor is finished.

<!-- implementation -->

# One check at the use-case boundary

Extend `modules/customer_team` with `BusinessAccess`. The client reads its own grants through `myAccess` and may hide actions. Only the server can authorize them. Resolve the actor and input at the HTTP boundary, then check access inside the use case before any provider call.

## Evaluate one request

Server

1. Find an active member in the correct business. Deny missing, disabled, suspended, removed or banned users. Fail closed on read errors.
2. The owner has all catalog permissions, including future ones. Reject unknown keys (R8). The original flow places the Admin shortcut before key validation. Confirm that ordering for unknown keys before implementation.
3. For business-wide actions, any assignment containing the key is enough.
4. For account actions, require the key and a matching bank or linked account within a single assignment. Apply the all-only exceptions for opening and connecting accounts.
5. Read current assignments in one joined query per call. No session grants, token snapshots, cross-request cache or per-row lookups. Filter before counting, paging or summing.

## Four operations and their return values

Proposed API

All in `apps/api-badger/src`. Follow the layering in `CLAUDE.local.md`: use cases in `application/`, modules only wire, repositories return `Option` and typed failures, lock before writing shared state.

**6.1 Access check (new)** — `modules/customer_team`

A `BusinessAccess` service (a `Context.Service` defined in `application/`, implemented in `infrastructure/`):

- `require(actor, permission, account?)` — succeeds or fails with a typed denial. `account` is a bank account id or a linked account id and is mandatory for permissions in the Accounts and Payments groups (except the two "all accounts only" cases in Permission catalog).
- `visibleAccounts(actor, permission)` — returns `all` or the list of bank and linked account ids the actor holds that permission on. Used to filter lists.
- `membersWith(businessId, permission, account)` — active members holding that permission on that account. For approvals.
- `myAccess(actor)` — the actor's own assignments and effective permissions, for the frontend.

Rules: one query per call, joined, no per-row follow-ups. Deny when the member row is missing or disabled, the user is banned, the permission is not in the catalog, or the data cannot be read. Admin short-circuits to allowed. No caching across requests.

Names are a proposal; keep the four capabilities.

## Where responsibility changes hands

Architecture

The team service owns roles, assignments, invites and the audit events they emit. Payment and read modules call the access service. The existing audit trail and payment executor stay in place. Approvals may read eligibility and trigger execution after Q3. Store neither approval policies nor approver lists here.

```mermaid
---
config:
  layout: elk
---
%% template: system
flowchart LR
  subgraph web["Web app · apps/web-247-banking"]
    TeamPages["Team pages · roles, members, invites"]:::changed
    MoneyPages["Money pages · accounts, payments"]:::changed
  end
  subgraph api["API · apps/api-badger"]
    Handlers["HTTP handlers · effect/*-handlers.ts"]:::changed
    subgraph team["modules/customer_team"]
      TeamService["Team service · roles, invites"]:::changed
      BA["BusinessAccess check"]:::new
    end
    subgraph money["Money modules"]
      BillPay["bill_pay · pay_bill"]:::changed
      Transfers["Transfers · ACH, wire, USDC"]:::changed
      Linked["Linked transfers · linked_accounts"]:::changed
    end
    subgraph other["Other modules"]
      Reads["Account reads · accounts, transactions"]:::changed
      BizWide["Business-wide · recipients, invoices"]:::changed
    end
    Catalog["Permission catalog · core/auth"]:::changed
    Audit["Audit trail · core/audit_trail"]:::unchanged
    Exec["Payment execution · workflow"]:::unchanged
  end
  subgraph db["Role tables · customer_roles.ts"]
    RoleTables[("Role tables · role, member, invite")]:::changed
    NewTables[("New tables · permissions, accounts")]:::new
  end
  subgraph approvals["Approvals feature"]
    Policy["Approval policy · approvers, trigger"]:::separate
  end

  TeamPages -->|"roles, invites"| Handlers
  MoneyPages -->|"pay, transfer, list"| Handlers
  Handlers -->|"team operations"| TeamService
  Handlers -->|"pay, transfer"| money
  Handlers -->|"list, read"| other
  Handlers -->|"myAccess"| BA
  money -->|"require on paying account"| BA
  other -->|"filter lists, business-wide"| BA
  TeamService -->|"writes roles and permissions"| db
  TeamService -->|"before and after"| Audit
  BA -->|"checks keys"| Catalog
  BA -->|"one joined query"| db
  money -->|"current path until Q3"| Exec
  money -.->|"hand over, Q3"| Policy
  Policy -.->|"who may approve, Q3"| BA
  Policy -.->|"triggers execution"| Exec
```

## Map changes to modules

Impact

**`modules/customer_team` · `BusinessAccess`** · Backend · New

The one place that answers “may this person do X on account Y”, “which accounts may they see” and “who may approve on account Y”.

**`db/schema/customer_roles.ts`** · Backend · Changed

The table changes in the Data tab.

**`modules/customer_team` · roles, members, invites** · Backend · Changed

Roles carry permissions. A member or invite holds several roles with accounts. One Admin. A role in use cannot be deleted. Only the Admin manages.

**`core/auth/domain/permission.ts`** · Backend · Changed

Business permission keys become the catalog. The fixed `business:admin` list no longer decides business access; bank and platform staff are untouched.

**Use cases in `accounts`, `bill_pay`, `money_movement`, `linked_accounts`** · Backend · Changed

Check the account before acting. Filter lists before totals and paging. A hidden account answers “not found”.

**Use cases in `recipients`, `invoices`, bills** · Backend · Changed

Business-wide check. Account scope waits on Q1 and Q2.

**`packages/frontyr-api` customer-team contract** · Shared · Changed

Role permissions, several roles per person, and “my access” for the signed-in user.

**`areas/business/pages/roles`** · Frontend · Changed

Replace “Editing permissions is coming soon” with the permission switches.

**`areas/business/pages/team`** · Frontend · Changed

Member and invite pages pick several roles, each with accounts.

**Accounts, payments and bill pay pages** · Frontend · Changed

Hide or disable what the person cannot do; never rely on this for security.

**Approvals feature** · Other team · Separate

Reads `BusinessAccess`. Owns its own rules, data and execution.

# Follow a request

The first two paths contrast a permitted payment with a direct request against a hidden account. The denial example concerns a member with access only to Operating, unlike Alex, who can view Payroll.

## Submit a bill from Operating

Flow 01

A person with Initiate bill payments on Operating pays a bill from Operating. The permission check comes first; approval and execution belong to the approvals feature.

```mermaid
sequenceDiagram
  autonumber
  actor U as Person
  box Changed by this feature
  participant W as Web app
  participant H as HTTP handler
  participant PB as pay_bill use case
  end
  box New in this feature
  participant BA as BusinessAccess
  end
  box Changed by this feature
  participant DB as Role tables
  end
  box Separate: approvals feature
  participant AP as Approvals feature
  end
  box Unchanged
  participant EX as Bill payment execution
  end

  U->>W: Pays a bill from Operating
  Note over W: The source-account picker only lists accounts from visibleAccounts
  W->>H: Pay bill with funding account Operating
  H->>PB: Resolved actor and parsed input
  PB->>BA: require(actor, payment.initiateBillPayment, Operating)
  BA->>DB: One joined query for the actor's assignments
  DB-->>BA: Assignments, permissions and accounts
  Note over BA: Admin is always allowed. Each assignment is checked on its own accounts.
  BA-->>PB: Allowed
  alt Until Q3 is answered
    PB->>EX: Current execution path, behind the permission check
  else Proposed, depends on Q3
    PB->>AP: Hand over with payment type and funding account
    Note over AP: Proposed, depends on Q3
    AP->>AP: Evaluate the approval policy
    opt Policy requires approval
      AP->>BA: membersWith(business, payment.approve, Operating)
      BA-->>AP: Active members who may approve
      AP->>AP: Await approval
    end
    AP->>EX: Trigger execution
  end
  PB-->>H: Payment accepted
  H-->>W: Payment status
```

## Stop a payment from a hidden account

Flow 02

The same person tries to pay from Payroll, which none of their assignments cover. Payroll is not offered in the picker, so this is a direct API request.

```mermaid
sequenceDiagram
  autonumber
  actor U as Person
  box Changed by this feature
  participant W as Web app, API
  participant H as HTTP handler
  participant PB as pay_bill use case
  end
  box New in this feature
  participant BA as BusinessAccess
  end
  box Changed by this feature
  participant DB as Role tables
  end

  U->>W: Pays a bill from Payroll
  W->>H: Pay bill with funding account Payroll
  H->>PB: Resolved actor and parsed input
  PB->>BA: require(actor, payment.initiateBillPayment, Payroll)
  BA->>DB: One joined query for the actor's assignments
  DB-->>BA: Assignments cover Operating only
  BA-->>PB: Typed denial
  Note over PB: Stops before any provider call. Nothing reaches approvals or execution.
  PB-->>H: Denied
  H-->>W: Same not-found answer as an account that does not exist
  Note over H,W: Never forbidden for an account, so Payroll is not revealed (D9)
```

## Activate the invitation atomically

Flow 03

The Admin chooses roles and accounts at invite time; nothing is granted until the person accepts (D7).

```mermaid
sequenceDiagram
  autonumber
  actor A as Admin
  actor N as New member
  box Changed by this feature
  participant W as Web app
  participant H as HTTP handler
  participant TS as Team service
  participant DB as Role tables
  end

  A->>W: Invites a person with one or more role and accounts rows
  W->>H: invite with assignments
  H->>TS: invite
  Note over TS: Only the Admin may invite. Role and accounts must belong to the business.
  TS->>DB: Store invitation roles and their accounts
  Note over DB: Nothing is granted while the invite is pending
  N->>W: Accepts the invitation
  W->>H: Accept invitation
  H->>TS: acceptInvitation
  TS->>DB: Read the invitation's assignments
  alt At least one assignment still valid
    TS->>DB: Copy assignments in the same transaction
    Note over TS,DB: Entries whose role or selected account no longer exists are dropped
    TS-->>H: Accepted
    H-->>W: The new member has the invite's roles
  else Nothing left after dropping
    TS-->>H: Conflict
    H-->>W: Acceptance fails so the Admin can re-invite
  end
```

## Review and commit a role edit

Flow 04

The change is saved once and applies on each affected person's next request, because permissions are read on every request (D8).

```mermaid
sequenceDiagram
  autonumber
  actor A as Admin
  actor P as Affected person
  box Changed by this feature
  participant W as Web app
  participant H as HTTP handler
  participant TS as Team service
  participant UC as Use case
  end
  box New in this feature
  participant BA as BusinessAccess
  end
  box Changed by this feature
  participant DB as Role tables
  end

  A->>W: Switches permissions on the role page
  A->>W: Review changes
  W-->>A: Added and removed permissions and the affected people
  A->>W: Save changes
  W->>H: PUT /roles/:id with permission keys
  H->>TS: updateRole
  Note over TS: Only the Admin may edit. The Admin role is locked. Keys must be in the catalog.
  alt Role changed since it was loaded
    TS-->>W: Rejected, review the changes again
  else Up to date
    TS->>DB: Replace the role's permission rows
    TS->>DB: Audit event with before and after keys
    TS-->>W: Saved, applies right away
  end
  P->>W: Next action, for example a payment
  W->>H: Request
  H->>UC: Call the use case
  UC->>BA: require(actor, permission, account)
  BA->>DB: Read assignments and permissions fresh
  Note over BA: No caching across requests, nothing kept in the session or a token
  BA-->>UC: Allowed or denied under the new permissions
  UC-->>H: Result
```

## Look up eligible approvers

Proposed · Q3

Every step here is proposed and depends on Q3. The lookups would be an in-process service, not an HTTP endpoint.

```mermaid
sequenceDiagram
  autonumber
  actor R as Approver
  box Separate: approvals feature
  participant AP as Approvals feature
  end
  box New in this feature
  participant BA as BusinessAccess
  end
  box Changed by this feature
  participant DB as Role tables
  end

  Note over AP,BA: Proposed, depends on Q3
  AP->>BA: membersWith(business, payment.approve, account)
  BA->>DB: Members with payment.approve on the account
  DB-->>BA: Matching assignments
  Note over BA: Missing, disabled or banned members are left out
  BA-->>AP: Active members who may approve on that account
  Note over AP: Approvals decides who counts, how many and whether the Admin needs approval
  opt An approver acts
    R->>AP: Approves the payment
    Note over AP,BA: Proposed, depends on Q3
    AP->>BA: require(approver, payment.approve, account)
    BA-->>AP: Allowed or typed denial
  end
```

# Data

Each assignment connects one role to a member or invitation. Only a selected scope needs account links. No tables or columns are removed. Admin uses a locked role with all accounts.

```mermaid
---
config:
  layout: elk
---
erDiagram
  businesses {
    id id PK
    text name
    id auth_organization_id
  }
  auth_user {
    id id PK
    text name
    text email
    enum role "meaning changes"
  }
  auth_organization_member {
    id id PK
    id organization_id
    id user_id FK
    text role "unused"
    timestamp disabled_at
    timestamp created_at
  }
  auth_organization_invitation {
    id id PK
    id organization_id
    text email
    text name
    mixed role
    mixed user_role
    text status
    id inviter_id FK
    id invited_user_id FK
    timestamp expires_at
    timestamp created_at
  }
  customer_access_role {
    id id PK
    id business_id FK
    text name
    text normalized_name "unique per business"
    text description
    enum kind "new: admin or custom"
    timestamp created_at
  }
  customer_member_role {
    id id PK "new primary key"
    id member_id FK "no longer unique"
    id role_id FK
    enum account_scope "new: all or selected"
  }
  customer_invitation_role {
    id id PK "new primary key"
    id invitation_id FK "no longer unique"
    id role_id FK
    enum account_scope "new: all or selected"
  }
  customer_access_role_permission {
    id role_id PK, FK
    text permission PK
  }
  customer_member_role_account {
    id member_role_id PK, FK
    id account_id PK, FK
  }
  customer_member_role_linked_account {
    id member_role_id PK, FK
    id linked_account_id PK, FK
  }
  customer_invitation_role_account {
    id invitation_role_id PK, FK
    id account_id PK, FK
  }
  customer_invitation_role_linked_account {
    id invitation_role_id PK, FK
    id linked_account_id PK, FK
  }
  accounts {
    id id PK
    id account_holder_id
    text name
    boolean is_live_mode
    timestamp created_at
  }
  linked_accounts {
    id id PK
    id business_id FK
    text name
    text source_name
    timestamp linked_at
    timestamp disconnected_at
  }

  auth_user ||--o{ auth_organization_member : "user_id"
  auth_user |o--o{ auth_organization_invitation : "invited_user_id"
  businesses ||--o{ customer_access_role : "business_id"
  businesses ||--o{ linked_accounts : "business_id"
  auth_organization_member ||--o{ customer_member_role : "member_id"
  auth_organization_invitation ||--o{ customer_invitation_role : "invitation_id"
  customer_access_role ||--o{ customer_member_role : "role_id"
  customer_access_role ||--o{ customer_invitation_role : "role_id"
  customer_access_role ||--o{ customer_access_role_permission : "role_id"
  customer_member_role ||--o{ customer_member_role_account : "member_role_id"
  customer_member_role ||--o{ customer_member_role_linked_account : "member_role_id"
  customer_invitation_role ||--o{ customer_invitation_role_account : "invitation_role_id"
  customer_invitation_role ||--o{ customer_invitation_role_linked_account : "invitation_role_id"
  accounts ||--o{ customer_member_role_account : "account_id"
  accounts ||--o{ customer_invitation_role_account : "account_id"
  linked_accounts ||--o{ customer_member_role_linked_account : "linked_account_id"
  linked_accounts ||--o{ customer_invitation_role_linked_account : "linked_account_id"
  class customer_access_role_permission,customer_member_role_account,customer_member_role_linked_account,customer_invitation_role_account,customer_invitation_role_linked_account new
  class customer_access_role,customer_member_role,customer_invitation_role,auth_user changed
  class businesses,auth_organization_member,auth_organization_invitation,accounts,linked_accounts unchanged
```

## Move one business per transaction

Q4 · Migration

Migration, in one transaction per business:

1. Insert the Admin role row (`kind = admin`).
2. Insert the three starting roles with their permissions, skipping a name that already exists.
3. Give the first member of the business (earliest `created_at`) an Admin assignment with `all`.
4. Existing custom roles keep their name and description and get no permission rows. Members holding them keep the assignment with `all`.
5. Members who have no role row today, other than the first member, are extra Admins. **Do not decide what they get. This is Q4.** The migration must fail loudly if it finds any, until Q4 is answered.

If bills or invoices become account-scoped (Q1, Q2), invoices need no new tables; bills would need a “pay from” account column.

## Keys, cascades and business locks

Storage

Full columns and relationships: the Data model section and `data-model.json`. All in `db/schema/customer_roles.ts`. Use the `drizzle-migrations` skill.

Changed tables:

- `customer_access_role`: add `kind` enum (`admin` | `custom`), not null, default `custom`. Add a partial unique index: one `admin` row per business.
- `customer_member_role`: add `id` as the primary key; `member_id` becomes a plain indexed foreign key. Add `account_scope` enum (`all` | `selected`), not null. Existing rows get `all`.
- `customer_invitation_role`: the same two changes.

New tables:

- `customer_access_role_permission`: `role_id`, `permission`; primary key on both; cascade on role delete. The Admin role has no rows.
- `customer_member_role_account`: `member_role_id`, `account_id`; primary key on both; cascade on assignment delete.
- `customer_member_role_linked_account`: `member_role_id`, `linked_account_id`; same shape.
- `customer_invitation_role_account` and `customer_invitation_role_linked_account`: the same two tables for invites.

Constraints to enforce in the use case, inside the business lock the module already takes (`lockCustomer`): the role, the member or invite, and every selected account belong to the same business; `selected` has at least one row; Admin is `all`; one Admin assignment per business.

Unchanged: `auth_user.role` keeps its values and only marks the user as a business user. `auth_organization_member.role` stays unused. No column or table is dropped.

## customer_access_role

7 fields

`id` · id · Unchanged  
Primary key

`business_id` · id · Unchanged  
→ businesses.id

`name` · text · Unchanged

`normalized_name` · text · Unchanged  
Unique per business

`description` · text · Unchanged

`kind` · enum · New  
`admin` or `custom`. Today Admin is not a row; it becomes one locked row per business

`created_at` · timestamp · Unchanged

## customer_member_role

4 fields

`id` · id · New  
New primary key, so a member can hold several roles

`member_id` · id · Changed  
→ auth_organization_member.id. Was the primary key (one role per member)

`role_id` · id · Unchanged  
→ customer_access_role.id. A role in use cannot be deleted

`account_scope` · enum · New  
`all` (includes accounts opened later) or `selected`. Always `all` for Admin

## customer_invitation_role

4 fields

`id` · id · New  
New primary key, so an invite can carry several roles

`invitation_id` · id · Changed  
→ auth_organization_invitation.id. Was the primary key

`role_id` · id · Unchanged  
→ customer_access_role.id

`account_scope` · enum · New  
Same as on customer_member_role. Copied to the member when the invite is accepted

## customer_access_role_permission

2 fields

`role_id` · id · New  
→ customer_access_role.id

`permission` · text · New  
Key from the code catalog. Primary key is role + permission. The Admin role stores no rows; it always has every key

## customer_member_role_account

2 fields

`member_role_id` · id · New  
→ customer_member_role.id

`account_id` · id · New  
→ accounts.id. Rows only when scope is `selected`

## customer_member_role_linked_account

2 fields

`member_role_id` · id · New  
→ customer_member_role.id

`linked_account_id` · id · New  
→ linked_accounts.id. Rows only when scope is `selected`

## customer_invitation_role_account

2 fields

`invitation_role_id` · id · New  
→ customer_invitation_role.id

`account_id` · id · New  
→ accounts.id. Rows only when scope is `selected`

## customer_invitation_role_linked_account

2 fields

`invitation_role_id` · id · New  
→ customer_invitation_role.id

`linked_account_id` · id · New  
→ linked_accounts.id. Rows only when scope is `selected`

## auth_user

4 fields

`id` · id · Unchanged  
Primary key

`name, email` · text · Unchanged

`role` · enum · Changed  
Same values. For business users it now only says “business user”; access comes from their roles

`…` ·  · Unchanged  
Verification, ban and timestamp columns

## auth_organization_member

6 fields

`id` · id · Unchanged  
Primary key

`organization_id` · id · Unchanged  
→ auth_organization.id, which the business points to

`user_id` · id · Unchanged  
→ auth_user.id

`role` · text · Unchanged  
Unused today and stays unused

`disabled_at` · timestamp · Unchanged

`created_at` · timestamp · Unchanged

## auth_organization_invitation

7 fields

`id` · id · Unchanged  
Primary key

`organization_id` · id · Unchanged  
→ auth_organization.id

`email, name` · text · Unchanged

`role, user_role` · mixed · Unchanged

`status` · text · Unchanged

`inviter_id, invited_user_id` · id · Unchanged  
→ auth_user.id

`expires_at, created_at` · timestamp · Unchanged

## businesses

3 fields

`id` · id · Unchanged  
Primary key

`name` · text · Unchanged

`auth_organization_id` · id · Unchanged

## accounts

5 fields

`id` · id · Unchanged  
Primary key

`account_holder_id` · id · Unchanged  
→ account_holders.id, which carries the business

`name` · text · Unchanged

`is_live_mode` · boolean · Unchanged

`created_at` · timestamp · Unchanged

## linked_accounts

5 fields

`id` · id · Unchanged  
Primary key

`business_id` · id · Unchanged  
→ businesses.id

`name, source_name` · text · Unchanged

`linked_at, disconnected_at` · timestamp · Unchanged

`…` ·  · Unchanged  
Provider, asset, token and balance columns
