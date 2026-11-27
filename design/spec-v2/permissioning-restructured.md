---
title: Permissioning
type: spec
summary: Let a business give each teammate the right actions on the right
  accounts, without changing the approval policy.
---

# Summary

## What it does

A business owner creates reusable roles, assigns them to people, and chooses either selected accounts or all current and future accounts. The app only shows and enables what that person can use.

```mermaid
%% labels: always
flowchart LR
  P["Person · a team member"]:::unchanged
  A["Assignment · a role plus its accounts"]:::changed
  R["Role · reusable, per business"]:::changed
  K["Permissions · granular actions"]:::new
  Acc["Accounts · all, or selected ones"]:::unchanged
  P -->|"holds one or more"| A
  A -->|"points at one"| R
  R -->|"switches on"| K
  A -->|"applies to"| Acc
```

## Why

| | Today, on merged master | Proposed |
| --- | --- | --- |
| What a role allows | Every role gives full access. | A role holds the permissions the business switches on. |
| Roles per person | One. | Several, each with its own accounts. |
| Accounts | Every person sees every account. | All current and future accounts, or selected accounts, per role. |
| Admin | A member without a role is an Admin, and invites default to Admin. | Exactly one Admin per business: the owner. |

## Expected outcomes

- **Granular roles:** roles contain granular actions; each assignment pairs a role with bank and linked accounts.
- **Separate payment types:** payment initiation is separate for ACH, wire, USDC, bill pay, internal transfers and linked-account transfers.
- **Scoped approval:** approving payments is its own account-scoped permission.
- **One manager:** only the Admin manages the team, roles and access.
- **Policy stays in charge:** permissions never bypass the approval policy; the policy decides when approval is needed.
- **Bill pay first:** the first integrated flow is bill pay, after the payment-processing async refactor.

## Not in this spec

- **Bank and platform staff:** they keep their current access model (D1).
- **Approval rules:** exemptions, thresholds, self-approval, approval counts and execution belong to the approvals workstream (D15).
- **Passing on the Admin role:** giving the Admin role to someone else (D5).

# Behaviour

## What a business can do

1. **Create a role:** an administrator selects the actions a role may perform. Saving a role alone grants nothing.
2. **Assign with scope:** the administrator assigns the role to a member for selected accounts, or all current and future accounts. Bank and linked-account scope stay separate.
3. **Initiate safely:** a Payments preparer assigned to Operating can initiate a bill payment from Operating, but cannot initiate one from Payroll.
4. **Approve safely:** an approver can approve payment requests only for accounts included in their assignment.
5. **Follow policy:** the approval workflow reads these permissions, then decides whether a request needs approval. It may allow an owner exemption, threshold rule or looser same-company transfer without a permission-model exception.
6. **See effective access:** the member view explains which role grants an action for the selected account.
7. **Handle restriction:** a person without the capability sees a clear restricted state; direct API requests deny without revealing another account.
8. **Revoke:** removing an assignment stops future access while preserving unrelated assignments. Existing approval-workflow handling of pending requests remains its responsibility.

## Where this feature stops in a payment

A payment request has five steps. This feature owns two of them.

```mermaid
%% template: steps
flowchart LR
  A["1. Initiate: exact permission on the funding account"]:::new
  B["2. Evaluate policy: owned by the approval workstream"]:::separate
  C["3. Await approval: only when the policy requires it"]:::separate
  D["4. Approve: scoped Approve payments permission"]:::new
  E["5. Execute: the approval workflow triggers execution"]:::separate
  A --> B --> C --> D --> E
```

> [!NOTE]
> **Boundary:** this feature supplies customer permissions and scope. The separate approval workstream owns approval rules, exemptions, thresholds, self-approval, approval counts and execution behavior.

## One person, three accounts

Alex holds two roles: Payments operator on Operating and Tax reserve, and Bookkeeper on Payroll. Each role is checked on its own accounts.

| Alex wants to… | Operating | Tax reserve | Payroll | Why |
| --- | --- | --- | --- | --- |
| View the account and its transactions | Allowed | Allowed | Allowed | Both roles include viewing accounts. |
| Pay a bill from the account | Allowed | Allowed | Denied | Initiate bill payments comes with Payments operator, which does not cover Payroll. |
| Send an ACH payment | Allowed | Allowed | Denied | The same: the permission is on Operating and Tax reserve only. |
| Send a wire | Denied | Denied | Denied | Neither role has Initiate domestic wires. Each payment type is separate. |
| Approve a payment | Denied | Denied | Denied | Neither role has Approve payments. |
| Rename the account | Denied | Denied | Denied | Neither role has Open and rename accounts, so the rename pencil is hidden. |

## What a person sees

- **Has the permission:** the action is shown and enabled.
- **Can view the account, lacks the action:** a primary control such as Transfer is disabled with a tooltip saying they don’t have permission. A secondary control such as the rename pencil is hidden. No notice panels (D19).
- **Cannot view the account:** it answers “Account not found”, the same as an account that does not exist, and is left out of lists, pickers and totals (D9).

## What a role can hold

These groups are what the role editor shows. Keys for every permission are in the Instructions part.

| Group | Scope | Permission | Key |
| --- | --- | --- | --- |
| Accounts | Account | View accounts, balances, receiving details and transactions | |
| Accounts | Account | View, refresh and inspect linked-account balances and deposit addresses | |
| Accounts | Account | Open accounts, view openings and rename accounts | |
| Accounts | Account | Connect, manage consent for and disconnect linked accounts | |
| Payments | Account | Initiate ACH payments | `payment.initiateAch` |
| Payments | Account | Initiate domestic wires | `payment.initiateWire` |
| Payments | Account | Initiate USDC payments | `payment.initiateUsdc` |
| Payments | Account | Initiate bill payments | `payment.initiateBillPayment` |
| Payments | Account | Initiate internal transfers | `payment.initiateInternalTransfer` |
| Payments | Account | Initiate transfers from linked accounts | `payment.initiateLinkedTransfer` |
| Payments | Account | Approve payments | `payment.approve` |
| Recipients | Customer | View recipients and payment methods | |
| Recipients | Customer | Create and archive recipients | |
| Recipients | Customer | Add, rename, archive and restore payment methods | |
| Bills | Customer | View bills | |
| Bills | Customer | Create, open and void bills | |
| Invoicing | Customer | View invoices, customers, items and settings | |
| Invoicing | Customer | Create, mark paid and cancel invoices | |
| Invoicing | Customer | Create, edit and delete items; edit branding, numbering, defaults and memo | |
| User management | Customer | View members, assignments and roles | |

- **Bills:** payment initiation is in Payments because it is funding-account scoped.
- **User management:** inviting people and managing roles and access are Admin only, not grantable.

Every business starts with three roles. They can be edited, renamed or deleted.

| Role | What it is for | Permissions |
| --- | --- | --- |
| Payments operator | Prepares payments and transfers for approval. | `account.view`, `payment.initiateAch`, `payment.initiateBillPayment`, `payment.initiateInternalTransfer`, `recipient.view`, `recipient.manage`, `bill.view` |
| Approver | Reviews and approves payments that others prepare. | `account.view`, `payment.approve`, `recipient.view`, `bill.view` |
| Bookkeeper | Keeps bills and invoices up to date without moving money. | `account.view`, `recipient.view`, `bill.view`, `bill.manage`, `invoice.view`, `invoice.manage` |

# Decisions

## Open questions

Each one keeps the spec Pending. The card says what it blocks and what happens until it is answered.

| # | Question | Decision | Blocks | Until answered | Status |
| --- | --- | --- | --- | --- | --- |
| Q1 | Are bills limited to selected accounts? | Undecided. A bill belongs to the business and a recipient; it has no account until someone pays it. Scoping bills would need a “pay from” account on each bill. Paying a bill is checked against the funding account either way. | Account filtering of bills; a “pay from” column on bills. | Bills are business-wide; only the payment checks the funding account. | Open |
| Q2 | Are invoices limited to selected accounts? | Undecided. Every invoice has a destination account and shows its account and routing numbers, so invoices can follow the selected accounts. Items, customers and settings have no account. | Account filtering of invoices and of the destination-account picker. | Invoicing is business-wide. | Open |
| Q3 | What can the approvals feature ask this feature? | Proposed: two read-only lookups. “May this person do X on account Y?” and “Who may approve payments on account Y?” Approvals owns its rules and data, including whether the Admin needs approval at all (our expectation: no). To confirm with the approvals owner. | The hand-over to approvals in bill pay and the other payment flows. | The current execution path stays behind the permission check. | Open |
| Q4 | What happens to extra Admins that exist today? | Undecided. The merged app lets the owner invite people as Admin, and a member without a role is an Admin. With exactly one Admin, the others need a role when the migration runs. | The migration. | The migration fails when it finds an extra Admin. | Open |

## Decided

Where the spec names an option it turned down, the card shows it.

| # | Area | Question | Decision | Not chosen | Status |
| --- | --- | --- | --- | --- | --- |
| D1 | Scope and boundary | Who is this for? | Business users only. Bank and platform staff keep their current access model. |  | Decided |
| D14 | Scope and boundary | Can a permission skip approval? | No. The approval rules decide when approval is needed. |  | Decided |
| D15 | Scope and boundary | Who owns approval rules? | The approvals workstream. It reads access from this feature and triggers execution. |  | Decided |
| D2 | Roles | Can a business make its own roles? | Yes. We also create Payments operator, Approver and Bookkeeper for each business; these can be edited, renamed or deleted. Admin is built in and cannot be changed. |  | Decided |
| D10 | Roles | Do we keep role history? | No versions. Changes to roles and access go to the audit trail. A new permission we add later is never switched on in existing roles; Admin always has everything. | Role versions. | Decided |
| D11 | Roles | What happens when a role or account goes away? | A role that still has people cannot be deleted. A closed account stays in the access it was selected for. |  | Decided |
| D20 | Roles | How are permissions laid out on a role? | In sections that open and close, one per area. |  | Decided |
| D3 | People and accounts | How many roles can one person have? | Several. Each is a role plus the accounts it applies to. Access is everything those add up to. |  | Decided |
| D4 | People and accounts | Which accounts can a role apply to? | Selected accounts, or all accounts including ones opened later. Linked accounts are in the same picker as bank accounts. |  | Decided |
| D17 | People and accounts | How are accounts chosen for a role? | One choice per role: “All current and future accounts” or “Specific accounts” with a ticked list. No separate dropdown. | A separate dropdown. | Decided |
| D18 | People and accounts | Where does the Admin see what a person can do? | In each role box on the person’s page, which lists what that role allows. There is no separate per-account summary. | A separate per-account summary. | Decided |
| D5 | Admin | Who is the Admin? | Exactly one per business: the owner, who is the first user of the business. Admin always covers all accounts and cannot be disabled, removed or given to someone else for now. | Giving the Admin role to someone else, for now. | Decided |
| D6 | Admin | Who can manage the team, roles and access? | Only the Admin. The owner invites people and assigns their roles. Inviting, editing roles, changing access and choosing payment approvers are not grantable permissions in this version. | Grantable permissions for inviting, editing roles, changing access and choosing payment approvers, in this version. | Decided |
| D7 | Timing | When are roles and accounts chosen for a new person? | At invite time. Nothing is granted until they accept. |  | Decided |
| D8 | Timing | When does a change take effect? | Immediately, on the person’s next action. |  | Decided |
| D9 | What people see | What does someone see for an account they cannot view? | “Account not found”. The account is left out of lists and pickers. | Answering “forbidden”, which would reveal that the account exists. | Decided |
| D19 | What people see | How is a missing permission shown? | No notice panels. The action is hidden, or disabled with a tooltip saying the person doesn’t have permission. | Notice panels. | Decided |
| D12 | Rollout and storage | How do existing businesses move over? | One migration for everyone: the first user of each business gets the Admin role. Existing custom roles start with no permissions. No per-business switch and no fallback to the old model. | A per-business switch; a fallback to the old model. | Decided |
| D13 | Rollout and storage | Where is a business user’s role stored? | In new role and assignment tables. The existing `auth_user.role` only marks someone as a business user. The Admin role is assigned through the same tables as every other role; there is no separate owner field. | A separate owner field. | Decided |
| D16 | Rollout and storage | Which flow goes first? | Bill pay, after the payment async refactor is finished. |  | Decided |

# Requirements

Each requirement sits next to the test that proves it. R1–R31 match acceptance tests 1–31 in the Instructions part.

| Area | # | Requirement | Accepted when |
| --- | --- | --- | --- |
| Access check | R1 | Each role is checked on its own accounts | Pay on Operating plus view on Payroll allows a bill payment from Operating and denies one from Payroll. |
| Access check | R2 | Each payment type is separate | `payment.initiateAch` alone denies a wire, a USDC payment, an internal transfer and a bill payment. |
| Access check | R3 | “All accounts” includes accounts opened later | An `all` assignment covers an account opened after the assignment was made. |
| Access check | R4 | “Selected accounts” never grows on its own | A `selected` assignment does not cover an account opened later. |
| Access check | R5 | Approving is scoped to the account | `payment.approve` on Operating does not allow approving on Payroll. |
| Access check | R6 | Business-wide permissions need no account | Two assignments with the same business-wide permission grant it once; neither needs a matching account. |
| Access check | R7 | Disabling a member takes effect at once | A disabled member is denied everything on the next request. |
| Access check | R8 | Only catalog permissions exist | An unknown permission key is denied. |
| Access check | R9 | The Admin always has everything | Admin is allowed everything, including a key added after the role was created. |
| Access check | R10 | The approver lookup lists active members only | `membersWith` returns only active members holding the permission on that account. |
| Team and roles | R11 | Only the Admin manages the team, roles and access | A non-Admin cannot invite, cancel an invite, disable a member, change access or create, edit or delete a role, whatever roles they hold. |
| Team and roles | R12 | The Admin is locked | The Admin's assignments cannot be changed, and the Admin cannot be disabled. |
| Team and roles | R13 | There is one Admin | Nobody can be given the Admin role. |
| Team and roles | R14 | A role in use cannot be deleted | A role that is assigned to a member cannot be deleted. |
| Team and roles | R15 | A role on a pending invite cannot be deleted | A role that is on a pending invite cannot be deleted. |
| Team and roles | R16 | A member always holds a role | Saving a member with no assignments is rejected. |
| Team and roles | R17 | “Selected accounts” needs at least one account | Saving a `selected` assignment with no accounts is rejected. |
| Team and roles | R18 | Accounts stay inside the business | Selecting an account of another business is rejected. |
| Team and roles | R19 | A role change applies on the next request | Removing a permission from a role denies it to its holders on their next request. |
| Team and roles | R20 | An invite grants nothing until accepted | An invite grants nothing before acceptance. |
| Team and roles | R21 | Accepting copies the invite’s roles | On acceptance the member has exactly the invite's assignments. |
| Team and roles | R22 | Every change is audited | Each role and access change writes an audit event with before and after. |
| Accounts and payments | R23 | A hidden account leaves no trace | A hidden account is absent from the account list and from balance totals. |
| Accounts and payments | R24 | Hidden answers “not found” | A hidden account returns the same not-found error as a non-existent id. |
| Accounts and payments | R25 | Viewing does not allow managing | An account the person can view but not manage can be read and cannot be renamed. |
| Accounts and payments | R26 | The check comes before any provider call | `pay_bill` checks the funding account before any provider call. |
| Accounts and payments | R27 | A payment does not reveal a hidden account | A bill payment from a hidden account is returned without account details. |
| Migration | R28 | The owner becomes the Admin | The first member of a business becomes Admin on all accounts. |
| Migration | R29 | Every business gets the starting roles | Each business gets the Admin role and the three starting roles. |
| Migration | R30 | Old custom roles grant nothing | An existing custom role keeps its name and has no permissions. |
| Migration | R31 | Extra Admins stop the migration | The migration fails when a business has extra Admins (until Q4 is answered). |
| Frontend | R32 | The screens work at both sizes and by keyboard | The screens in Screens are exercised at desktop and 390 px width, with keyboard only, as the Admin, as a member with `team.view`, and as a member without it. |

# Use Cases

## See who has which roles on which accounts

Changed · `/business/users`

The merged Team page gains an Accounts column, and the Role column can list several roles.

- “All accounts” is shown as such; otherwise the account name or a count.
- The owner is the only Admin.
- The Roles tab gains a Permissions column.

![Team page listing four people with their roles, accounts and status](/files/72f29d82-9db2-4911-9355-05009e620a45 "Proposed · Team members · desktop")
![Mobile team list with roles and accounts under each person](/files/e34e2d67-b309-456f-af19-b33b5f12776f "Proposed · Team members · mobile")

<details>
<summary>Roles tab</summary>

![Roles tab listing Admin, Payments operator, Approver and Bookkeeper with permission counts and members](/files/7dfe66cf-7c28-4996-bc4f-fe7bb17e8ff2 "Proposed · /business/users/roles · desktop")

</details>

## Choose what a role can do

Changed · `/business/users/roles/$roleId`

The merged role page says “Editing permissions is coming soon”. That is replaced by one switch per permission, in sections that open and close.

- Each section shows how many permissions are on and whether it follows the person’s accounts or the whole business.
- Sections with nothing switched on start closed.
- Saving shows what was added and removed and who is affected. It applies right away.
- Admin is shown with every switch on and locked.

![Payments operator role page with collapsible permission sections; Invoicing and Team are closed](/files/8da818cf-32f6-4108-99c6-f160d8c8742e "Proposed · role permissions · desktop")
![Mobile role page with collapsible permission sections](/files/d9466207-393f-40fd-8782-fb515b7ee19f "Proposed · role permissions · mobile")

<details>
<summary>Review before saving</summary>

![Dialog listing the added permission and the affected person](/files/13e1c3d4-a84c-4255-a29d-9d8dfaad7c68 "Proposed · review dialog · desktop")

</details>

<details>
<summary>Admin role, locked</summary>

![Admin role page with every permission on and disabled](/files/0dcdc6a2-dcdf-44b9-87ff-5d889941cf13 "Proposed · /business/users/roles/admin · desktop")

</details>

## Give a person several roles, each on its own accounts

Changed · `/business/users/$id`

The merged member page lets you pick one role. That becomes a list of role boxes. Each box has the role, its accounts and what the role allows.

- Accounts is one choice: “All current and future accounts” or “Specific accounts”. The account list appears only for the second.
- Each box lists what its role allows, so there is no separate summary to look up.
- The owner’s page is read-only: Admin on all accounts.
- The invite form uses the same boxes; access starts when the invite is accepted.

![Member page for Alex Morgan with two role boxes, each showing the role, the accounts choice and what the role allows](/files/3c232b0e-1836-4d99-b5ed-a2b674c3fc02 "Proposed · member access · desktop")
![Mobile member page with role boxes](/files/f52ca945-6379-47c7-bd0b-ae49e2e10a53 "Proposed · member access · mobile")

<details>
<summary>Owner</summary>

![Owner page showing Admin on all accounts with a note that it cannot be changed](/files/18989bc9-3c5c-4c78-9d1e-15a9b10d38bc "Proposed · /business/users/$id for the owner · desktop")

</details>

<details>
<summary>Invite form</summary>

![Invite team member form with name, email and one role box](/files/97b79f4e-d2bb-4c6e-bc97-961ab3ba0d37 "Proposed · /business/users/create · desktop")

</details>

## Show what a person cannot do without extra notices

Changed · `/business/accounts/$id`

Shown as Alex, who can view Payroll but not pay from it.

- No notice panels. An action the person cannot use is hidden, or disabled with a tooltip saying they don’t have permission.
- Here Transfer is disabled with the tooltip, and the rename pencil is hidden.
- An account the person cannot view answers “Account not found”, the same as an account that does not exist.
- Hidden accounts are left out of lists, pickers and totals.

![Payroll account page with the Transfer button disabled and a tooltip saying the person has no permission to move money from this account](/files/cfedf94c-7b61-492b-9885-9f70e2cb2844 "Proposed · account without payment permission · desktop")
![Mobile account page with the Transfer button disabled](/files/96eb8335-73fc-4676-aed2-4452b80844bd "Proposed · account without payment permission · mobile")

<details>
<summary>Account they cannot view</summary>

![Account not found message with a back to accounts button](/files/a08292f3-e4ce-4a9c-9ca5-b84b14d91955 "Proposed · direct link to a hidden account · desktop")

</details>

## About the screens

> [!NOTE]
> **Where these screens come from:** every image is a capture of the real `apps/web-247-banking` app built from merged `origin/master` · `3649c88f6`. The Team, Roles, member and invite pages are the merged pages with the proposed changes added on top; data is illustrative (Northwind Trading) and nothing is saved to a server. Bills and invoicing are shown as business-wide until Q1 and Q2 are decided.

> [!NOTE]
> Saving a role or a person’s access updates the other screens until the page is reloaded. Creating an invite or a role is not wired. The account page uses fixed sample data.

<!-- implementation -->

# Architecture

## One new access check, used by every business use case

Proposed, not built. Roles and team management already live in `modules/customer_team` on merged `master` (`3649c88f6`). This feature extends that module; it does not add a new one.

Every business use case asks `BusinessAccess` before it acts. The approvals feature is separate work; the arrows to and from it are proposed and wait on Q3.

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
  money -->|"require on the paying account"| BA
  other -->|"visibleAccounts, business-wide"| BA
  TeamService -->|"writes roles and permissions"| db
  TeamService -->|"before and after"| Audit
  BA -->|"checks keys"| Catalog
  BA -->|"one joined query"| db
  money -->|"current path until Q3"| Exec
  money -.->|"hand over, Q3"| Policy
  Policy -.->|"who may approve, Q3"| BA
  Policy -.->|"triggers execution"| Exec
```

## What BusinessAccess answers

- **`require`:** may this person do X on account Y? It succeeds or fails with a typed denial.
- **`visibleAccounts`:** which accounts may they see? It returns `all` or a list, and is used to filter lists.
- **`membersWith`:** who may approve payments on account Y? Active members holding the permission on that account. For approvals.
- **`myAccess`:** what can I do? The person’s own assignments and effective permissions, for the web app.

The names are a proposal. Each check is one joined query, and lists are filtered in the query, before paging and totals.

## What changes where

| Area | Where | What changes | Kind |
| --- | --- | --- | --- |
| Backend | `modules/customer_team` · `BusinessAccess` | The one place that answers “may this person do X on account Y”, “which accounts may they see” and “who may approve on account Y”. | New |
| Backend | `db/schema/customer_roles.ts` | The tables in Data model. | Changed |
| Backend | `modules/customer_team` · roles, members, invites | Roles carry permissions. A member or invite holds several roles with accounts. One Admin. A role in use cannot be deleted. Only the Admin manages. | Changed |
| Backend | `core/auth/domain/permission.ts` | Business permission keys become the catalog. The fixed `business:admin` list no longer decides business access; bank and platform staff are untouched. | Changed |
| Backend | Use cases in `accounts`, `bill_pay`, `money_movement`, `linked_accounts` | Check the account before acting. Filter lists before totals and paging. A hidden account answers “not found”. | Changed |
| Backend | Use cases in `recipients`, `invoices`, bills | Business-wide check. Account scope waits on Q1 and Q2. | Changed |
| Shared | `packages/frontyr-api` customer-team contract | Role permissions, several roles per person, and “my access” for the signed-in user. | Changed |
| Frontend | `areas/business/pages/roles` | Replace “Editing permissions is coming soon” with the permission switches. | Changed |
| Frontend | `areas/business/pages/team` | Member and invite pages pick several roles, each with accounts. | Changed |
| Frontend | Accounts, payments and bill pay pages | Hide or disable what the person cannot do; never rely on this for security. | Changed |
| Other team | Approvals feature | Reads `BusinessAccess`. Owns its own rules, data and execution. | Separate |

# Data

## Five new tables, four changed, nothing removed

Proposed, not built. Existing tables are shown as they are on merged `master` (`3649c88f6`), where roles exist but every role gives full access and a person has one role. Nothing is removed in this feature.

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

Only the main columns of existing tables are drawn.

Only the main columns of existing tables are drawn.

## Rules

- **Access adds up:** a person’s access is the sum of their roles. Each one applies to all or selected accounts.
- **Admin is a row:** Admin becomes a real role row, assigned the same way as any other role.
- **One Admin:** each business has exactly one Admin, its first user. It cannot be removed or disabled.
- **Invites copy over:** roles chosen on an invite are copied to the member when the invite is accepted.
- **New permissions start off:** adding a permission to the catalog later does not switch it on in existing custom roles.
- **No versions:** roles have no versions. Changes are written to the existing audit trail.
- **Approvals live elsewhere:** approval rules live in the approvals feature, not here.

## Columns

| Table | Column | Type | Change | Notes |
| --- | --- | --- | --- | --- |
| customer_access_role | id | id | Unchanged | Primary key |
| customer_access_role | business_id | id | Unchanged | → businesses.id |
| customer_access_role | name | text | Unchanged | |
| customer_access_role | normalized_name | text | Unchanged | Unique per business |
| customer_access_role | description | text | Unchanged | |
| customer_access_role | kind | enum | New | `admin` or `custom`. Today Admin is not a row; it becomes one locked row per business |
| customer_access_role | created_at | timestamp | Unchanged | |
| customer_member_role | id | id | New | New primary key, so a member can hold several roles |
| customer_member_role | member_id | id | Changed | → auth_organization_member.id. Was the primary key (one role per member) |
| customer_member_role | role_id | id | Unchanged | → customer_access_role.id. A role in use cannot be deleted |
| customer_member_role | account_scope | enum | New | `all` (includes accounts opened later) or `selected`. Always `all` for Admin |
| customer_invitation_role | id | id | New | New primary key, so an invite can carry several roles |
| customer_invitation_role | invitation_id | id | Changed | → auth_organization_invitation.id. Was the primary key |
| customer_invitation_role | role_id | id | Unchanged | → customer_access_role.id |
| customer_invitation_role | account_scope | enum | New | Same as on customer_member_role. Copied to the member when the invite is accepted |
| customer_access_role_permission | role_id | id | New | → customer_access_role.id |
| customer_access_role_permission | permission | text | New | Key from the code catalog. Primary key is role + permission. The Admin role stores no rows; it always has every key |
| customer_member_role_account | member_role_id | id | New | → customer_member_role.id |
| customer_member_role_account | account_id | id | New | → accounts.id. Rows only when scope is `selected` |
| customer_member_role_linked_account | member_role_id | id | New | → customer_member_role.id |
| customer_member_role_linked_account | linked_account_id | id | New | → linked_accounts.id. Rows only when scope is `selected` |
| customer_invitation_role_account | invitation_role_id | id | New | → customer_invitation_role.id |
| customer_invitation_role_account | account_id | id | New | → accounts.id. Rows only when scope is `selected` |
| customer_invitation_role_linked_account | invitation_role_id | id | New | → customer_invitation_role.id |
| customer_invitation_role_linked_account | linked_account_id | id | New | → linked_accounts.id. Rows only when scope is `selected` |
| auth_user | id | id | Unchanged | Primary key |
| auth_user | name, email | text | Unchanged | |
| auth_user | role | enum | Changed | Same values. For business users it now only says “business user”; access comes from their roles |
| auth_user | … | | Unchanged | Verification, ban and timestamp columns |
| auth_organization_member | id | id | Unchanged | Primary key |
| auth_organization_member | organization_id | id | Unchanged | → auth_organization.id, which the business points to |
| auth_organization_member | user_id | id | Unchanged | → auth_user.id |
| auth_organization_member | role | text | Unchanged | Unused today and stays unused |
| auth_organization_member | disabled_at | timestamp | Unchanged | |
| auth_organization_member | created_at | timestamp | Unchanged | |
| auth_organization_invitation | id | id | Unchanged | Primary key |
| auth_organization_invitation | organization_id | id | Unchanged | → auth_organization.id |
| auth_organization_invitation | email, name | text | Unchanged | |
| auth_organization_invitation | role, user_role | mixed | Unchanged | |
| auth_organization_invitation | status | text | Unchanged | |
| auth_organization_invitation | inviter_id, invited_user_id | id | Unchanged | → auth_user.id |
| auth_organization_invitation | expires_at, created_at | timestamp | Unchanged | |
| businesses | id | id | Unchanged | Primary key |
| businesses | name | text | Unchanged | |
| businesses | auth_organization_id | id | Unchanged | |
| accounts | id | id | Unchanged | Primary key |
| accounts | account_holder_id | id | Unchanged | → account_holders.id, which carries the business |
| accounts | name | text | Unchanged | |
| accounts | is_live_mode | boolean | Unchanged | |
| accounts | created_at | timestamp | Unchanged | |
| linked_accounts | id | id | Unchanged | Primary key |
| linked_accounts | business_id | id | Unchanged | → businesses.id |
| linked_accounts | name, source_name | text | Unchanged | |
| linked_accounts | linked_at, disconnected_at | timestamp | Unchanged | |
| linked_accounts | … | | Unchanged | Provider, asset, token and balance columns |

## If the open questions change the data

If bills or invoices become account-scoped (Q1, Q2), invoices need no new tables; bills would need a “pay from” account column.

# Behaviour

## Pay a bill from an account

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

## Payment denied: no access to the account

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

## A new member accepts an invite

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

## The Admin edits a role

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

## The approvals feature asks who may approve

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

# Edge Cases

| Case | Result | What happens |
| --- | --- | --- |
| A person pays from an account none of their roles cover | Denied | It stops before any provider call; nothing reaches approvals or execution. The person gets the same not-found answer as for an account that does not exist. |
| A direct link to an account the person cannot view | Not found | “Account not found”, the same as for a random id. Never “forbidden” for an account. |
| A role is saved after someone else changed it | Rejected | The stale edit is rejected and reviewed again. A role edit never widens a member’s accounts. |
| An invite is accepted after its role or a selected account went away | Dropped | That entry is dropped. If nothing is left, acceptance fails with a conflict so the Admin can re-invite. |
| The member is suspended, removed, banned or from another customer | Denied | Denied on the next request, in the UI and for direct API access. |
| A permission key is not in the catalog, or the data cannot be read | Denied | The access check denies. |
| Someone deletes a role that a member or a pending invite still holds | Conflict | “Remove this role from everyone before deleting it.” |
| A member is saved with no role, or with selected accounts but none ticked | Rejected | The save is rejected. |
| A selected account is closed, or a linked account is disconnected | Kept | It stays in the access it was selected for. |
| An account is opened later | Kept | “All accounts” includes it. “Selected accounts” does not. |
| The migration finds extra Admins | Fails | It fails loudly until Q4 is answered. |

# Security

- **The backend decides:** the backend check is the security boundary. Hiding and disabling in the web app is a convenience.
- **Hidden accounts stay hidden:** a hidden account answers “not found”, never “forbidden”. A bill payment from a hidden account is returned without the account’s name or numbers.
- **Always current:** roles and accounts are read from the database on every request. Nothing is kept in the session or a token, and nothing is cached across requests.
- **Only the Admin manages:** inviting people, editing roles and changing access cannot be granted through a role.
- **Inside one business:** the role, the member or invite, and every selected account must belong to the same business.
- **Audit:** every role and access change writes an audit event with the actor, the target and the before and after.

<!-- instructions -->

# Read first

Feature ID: `permissioning`

Spec state: **Pending**. Four questions are open (see Open questions). Steps 1–5 of the delivery order can be built now. Step 6 and anything touching Q1–Q4 cannot.

Checked against merged `master` at `3649c88f6` on 23 November 2026. This area changes often. Before you start, fetch `master` and re-read the files in What exists today. If they differ from what is described here, stop and report the difference before writing code.

This file is regenerated every time the spec changes. If it disagrees with the Decisions tab of the spec, the Decisions tab wins; report the mismatch.

1. The Design and Implementation parts of this spec. Decisions are rows D1–D20 in Decisions; open questions are Q1–Q4. Use Cases has the target screens. Data has the tables; Architecture and Behaviour show how the parts call each other.
2. `apps/roadmap/public/specs/permissioning/data-model.json` — the same tables in machine-readable form.
3. `CLAUDE.md`, `apps/api-badger/AGENTS.md`, `docs/effect/index.md`, and `node_modules/effect/AGENTS.md` before writing Effect code.
4. `packages/247-banking-ui/CONVENTIONS.md` before any frontend work.

# What exists today

Backend, in `apps/api-badger/src`:

| Path                                                                                                    | What it does today                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `db/schema/customer_roles.ts`                                                                           | `customer_access_role` (business, name, normalized name, description). `customer_member_role` with `member_id` as primary key: one role per member. `customer_invitation_role` with `invitation_id` as primary key: one role per invite.                                                                            |
| `db/schema/auth.ts`                                                                                     | `auth_user.role` enum; business users are always `business:admin`. `auth_organization_member` with `disabled_at`. `auth_organization_invitation`.                                                                                                                                                                   |
| `modules/customer_team/application/team_service.ts`                                                     | `list`, `invite`, `cancelInvitation`, `acceptInvitation`, `listRoles`, `createRole`, `assignMemberRole`, `assignInvitationRole`. Admin is not stored: a member with no role row is Admin (`roleId ?? "admin"`), and a virtual `adminRole` is prepended to the role list. Every role returns `permissions: "admin"`. |
| `modules/customer_team/application/repository.ts`, `infrastructure/repository.ts`                       | Storage for the above.                                                                                                                                                                                                                                                                                              |
| `modules/customer_team/domain/access_role.ts`, `team.ts`, `audit_events.ts`                             | Role and invitation models; audit events `CustomerAccessRoleCreated`, `CustomerMemberRoleAssigned`, `CustomerInvitationRoleAssigned`.                                                                                                                                                                               |
| `core/auth/domain/permission.ts`                                                                        | Fixed permission list per `auth_user.role`. `business:admin` holds every business permission.                                                                                                                                                                                                                       |
| `core/auth/application/authorize.ts`                                                                    | `Authorize(actor, permission)`: a pure check against that fixed list. No account, no database.                                                                                                                                                                                                                      |
| `effect/customer-team-handlers.ts`                                                                      | HTTP handlers for the team API.                                                                                                                                                                                                                                                                                     |
| `modules/accounts/application/`                                                                         | `list_accounts_for_actor.ts`, `get_account_for_actor_by_id.ts`, `get_account_balances_by_actor.ts`, `get_account_details.ts`, `rename_account.ts`, `start_account_opening.ts`.                                                                                                                                      |
| `modules/bill_pay/application/`                                                                         | `list_bills.ts`, `get_bill.ts`, `create_bill.ts`, `open_bill.ts`, `void_bill.ts`, `pay_bill.ts`, `get_bill_payment.ts`. `bill_payments.funding_account_id` is the account a payment is made from.                                                                                                                   |
| `workflows/bill_payment_execution/`                                                                     | Executes a bill payment.                                                                                                                                                                                                                                                                                            |
| `modules/linked_accounts/application/`                                                                  | `list_linked_accounts.ts`, `get_linked_account.ts`, `start_connect.ts`, `start_manage.ts`, `disconnect_linked_account.ts`, `refresh_balance.ts`, `prepare_deposit.ts`, `request_withdrawal.ts`.                                                                                                                     |
| `modules/recipients/application/`, `modules/invoices/application/`, `modules/transactions/application/` | Business-wide today.                                                                                                                                                                                                                                                                                                |
| `core/audit_trail/`                                                                                     | Audit recording.                                                                                                                                                                                                                                                                                                    |

Shared contract: `packages/frontyr-api/customer-team.ts`. `CustomerAccessRole.permissions` is the literal `"admin"`. Members and invites carry one `roleId` and `roleName`.

Frontend, in `apps/web-247-banking/src`:

| Path                                                                                     | What it does today                                                   |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `areas/business/pages/team/team-page.tsx`, `team-presentation.tsx`                       | Team list: Name, Role, Status.                                       |
| `areas/business/pages/team/member-detail-page.tsx`                                       | Profile plus a single-role radio list (`roles/role-assignment.tsx`). |
| `areas/business/pages/team/invite-create-page.tsx`                                       | Name, email, one role (`roles/role-field.tsx`). Defaults to Admin.   |
| `areas/business/pages/team/invitation-detail-page.tsx`                                   | Invite detail with the same single-role radio list.                  |
| `areas/business/pages/roles/supported-roles-page.tsx`                                    | Roles list: Role, Description, Members.                              |
| `areas/business/pages/roles/role-detail-page.tsx`, `role-permissions.tsx`                | Role page. Shows "Editing permissions is coming soon."               |
| `areas/business/pages/roles/role-create-page.tsx`                                        | Name and description only.                                           |
| `areas/business/pages/accounts/[id].tsx`                                                 | Account page with an Access panel and an "Account not found" state.  |
| `areas/business/components/accounts/business-accounts-gate.tsx`                          | Loads the business's accounts for the whole app shell.               |
| `rpc/customer-team.ts`, `areas/business/pages/team/team-state.ts`, `roles/role-state.ts` | Client and queries.                                                  |

Scope of this feature: business users only (D1). Do not change how bank or platform staff are authorized.

# Settled rules

Each rule cites its decision row. Build exactly this; do not add options.

**Roles (D2, D10, D11)**

- A business creates, renames, edits and deletes its own roles.
- Every business has one built-in **Admin** role. It cannot be renamed, edited or deleted. It always has every permission, including ones added to the catalog later.
- Every business starts with three ordinary roles: **Payments operator**, **Approver**, **Bookkeeper** (permission sets in Permission catalog). They are normal roles: editable, renamable, deletable. Later changes to our templates do not touch existing businesses.
- The name "Admin" stays reserved (the merged code already rejects it).
- A role that is assigned to any member or pending invite cannot be deleted. Return a conflict and show "Remove this role from everyone before deleting it."
- No role versions. Every role or access change writes an audit event with the actor, the target and the before/after permission keys or assignments.
- A permission added to the catalog later is off in every existing custom role.

**People and access (D3, D4, D8)**

- A member holds one or more assignments. An assignment is one role plus an account scope.
- Account scope is `all` or `selected`. `all` covers every bank and linked account of the business, including ones opened later. `selected` is an explicit list of bank accounts and linked accounts, chosen in one picker.
- A member must always have at least one assignment. An assignment with `selected` and an empty list is invalid on save.
- Access is the sum of assignments, but each assignment is checked on its own accounts. Pay on Operating plus view on Payroll never means pay on Payroll.
- Business-wide permissions (recipients, team, and for now bills and invoicing) are granted by any assignment that holds them, whatever its accounts.
- The same role may appear twice for one person only with different account lists; reject exact duplicates.
- A closed bank account or a disconnected linked account stays in the selected lists it was in.
- Changes apply on the person's next request. Read assignments from the database on every request. Do not store permissions in the session or a token.

**Admin (D5, D6, D13)**

- Exactly one Admin per business: the first user of the business (the owner).
- Admin is always `all` accounts.
- Admin is stored as an ordinary assignment row pointing at the business's Admin role row. There is no separate owner column.
- The Admin cannot be disabled, removed, or given other roles, and nobody else can be given the Admin role. The Admin role is not offered in the role picker.
- Only the Admin can: view and change other people's access, invite and cancel invites, disable members, create, edit and delete roles. These are not permissions and cannot be granted through a role.
- The single grantable team permission is "View team members and roles" (read-only Team and Roles pages).

**Invites (D7)**

- The Admin picks one or more role-and-accounts rows on the invite form. No default role.
- Nothing is granted while the invite is pending.
- On acceptance, copy the invite's assignments to the new member in the same transaction, then they apply. If a selected account or the role no longer exists at acceptance, drop that entry; if nothing is left, fail the acceptance with a conflict so the Admin can re-invite.
- Assignments on a pending invite can be edited on the invitation page with the same editor.

**Hidden and view-only accounts (D9)**

- An account the person has no view permission on is treated as if it does not exist: it is absent from lists, pickers and totals, and a direct link returns the same not-found answer as a random id. Never return "forbidden" for an account.
- Do not add notice panels or banners about missing access (D19). An action the person cannot use is either hidden or shown disabled with a tooltip: "You don't have permission to …". Use disabled-with-tooltip where the action is a primary control of the page (for example Transfer on an account page), and hide secondary controls (for example the rename pencil). A disabled control must still be reachable by keyboard so the tooltip can be read.

**Approvals boundary (D14, D15)**

- A permission never skips approval. Whether a payment needs approval, who counts, amounts, self-approval and what happens to pending payments all belong to the approvals feature.
- This feature only answers access questions (see API contract). Do not store approval rules or approver lists.

**Rollout (D12, D16)**

- One migration for all businesses. No feature flag per business. No fallback to the fixed permission list for business users once this ships.
- Bill pay is the first payment flow to use the new checks, and only after the payment async refactor is finished. Confirm its status with its owner before step 4.

# Permission catalog

Twenty-one permissions in six groups. This is what the role editor shows and what a role stores. Keys follow the style of `core/auth/domain/permission.ts`. Where an existing key is listed, the catalog permission replaces it for business users; the existing checks in those use cases move to the new access check.

| Group      | Applies to          | Label in the UI                          | Key                                | Existing keys it covers                                                                               |
| ---------- | ------------------- | ---------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Accounts   | Selected accounts   | View accounts, balances and transactions | `account.view`                     | —                                                                                                     |
| Accounts   | Selected accounts   | View linked-account balances             | `linkedAccount.view`               | `linkedAccount.viewOwn`                                                                               |
| Accounts   | Selected accounts   | Open and rename accounts                 | `account.manage`                   | —                                                                                                     |
| Accounts   | Selected accounts   | Connect and disconnect linked accounts   | `linkedAccount.manage`             | `linkedAccount.connect`, `linkedAccount.manageOwn`                                                    |
| Payments   | Selected accounts   | Initiate ACH payments                    | `payment.initiateAch`              | —                                                                                                     |
| Payments   | Selected accounts   | Initiate domestic wires                  | `payment.initiateWire`             | —                                                                                                     |
| Payments   | Selected accounts   | Initiate USDC payments                   | `payment.initiateUsdc`             | —                                                                                                     |
| Payments   | Selected accounts   | Initiate bill payments                   | `payment.initiateBillPayment`      | —                                                                                                     |
| Payments   | Selected accounts   | Initiate internal transfers              | `payment.initiateInternalTransfer` | —                                                                                                     |
| Payments   | Selected accounts   | Initiate transfers from linked accounts  | `payment.initiateLinkedTransfer`   | —                                                                                                     |
| Payments   | Selected accounts   | Approve payments                         | `payment.approve`                  | —                                                                                                     |
| Recipients | Whole business      | View recipients and payment methods      | `recipient.view`                   | —                                                                                                     |
| Recipients | Whole business      | Create and archive recipients            | `recipient.manage`                 | —                                                                                                     |
| Recipients | Whole business      | Add and edit payment methods             | `paymentMethod.manage`             | —                                                                                                     |
| Bills      | Whole business (Q1) | View bills                               | `bill.view`                        | —                                                                                                     |
| Bills      | Whole business (Q1) | Create and void bills                    | `bill.manage`                      | —                                                                                                     |
| Invoicing  | Whole business (Q2) | View invoices, customers and items       | `invoice.view`                     | `invoice.viewOwn`, `invoiceCustomer.viewOwn`, `invoiceCatalogItem.viewOwn`, `invoiceSettings.viewOwn` |
| Invoicing  | Whole business (Q2) | Create, mark paid and cancel invoices    | `invoice.manage`                   | `invoice.create`, `invoice.markPaid`, `invoice.void`, `invoiceCustomer.create`                        |
| Invoicing  | Whole business (Q2) | Edit items and invoice settings          | `invoiceSettings.manage`           | `invoiceCatalogItem.manageOwn`, `invoiceSettings.manageOwn`                                           |
| Team       | Whole business      | View team members and roles              | `team.view`                        | `organizationUser.view`                                                                               |

Notes:

- "Open accounts" has no existing account to check against; it requires `account.manage` on an `all` assignment. "Connect linked accounts" likewise requires `linkedAccount.manage` on an `all` assignment.
- Payment permissions are checked on the funding (source) account. An internal transfer is checked on the source account; the destination must be viewable.
- Each payment type is separate. Holding one never implies another. `payment.approve` does not imply any initiate permission and the reverse.
- Admin-only actions that are not in the catalog: everything under `organizationUser.create` / `organizationUser.update`, role management, and customer identification (`customerIdentification.*`).

Starting roles created for every business:

| Role              | Permissions                                                                                                                                                 |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Payments operator | `account.view`, `payment.initiateAch`, `payment.initiateBillPayment`, `payment.initiateInternalTransfer`, `recipient.view`, `recipient.manage`, `bill.view` |
| Approver          | `account.view`, `payment.approve`, `recipient.view`, `bill.view`                                                                                            |
| Bookkeeper        | `account.view`, `recipient.view`, `bill.view`, `bill.manage`, `invoice.view`, `invoice.manage`                                                              |

Descriptions: "Prepares payments and transfers for approval." / "Reviews and approves payments that others prepare." / "Keeps bills and invoices up to date without moving money."

# Data changes

Full columns and relationships: the Data tab and `data-model.json`. All in `db/schema/customer_roles.ts`. Use the `drizzle-migrations` skill.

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

Migration, in one transaction per business:

1. Insert the Admin role row (`kind = admin`).
2. Insert the three starting roles with their permissions, skipping a name that already exists.
3. Give the first member of the business (earliest `created_at`) an Admin assignment with `all`.
4. Existing custom roles keep their name and description and get no permission rows. Members holding them keep the assignment with `all`.
5. Members who have no role row today, other than the first member, are extra Admins. **Do not decide what they get. This is Q4.** The migration must fail loudly if it finds any, until Q4 is answered.

# Backend work

All in `apps/api-badger/src`. Follow the layering in `CLAUDE.local.md`: use cases in `application/`, modules only wire, repositories return `Option` and typed failures, lock before writing shared state.

**6.1 Access check (new)** — `modules/customer_team`

A `BusinessAccess` service (a `Context.Service` defined in `application/`, implemented in `infrastructure/`):

- `require(actor, permission, account?)` — succeeds or fails with a typed denial. `account` is a bank account id or a linked account id and is mandatory for permissions in the Accounts and Payments groups (except the two "all accounts only" cases in Permission catalog).
- `visibleAccounts(actor, permission)` — returns `all` or the list of bank and linked account ids the actor holds that permission on. Used to filter lists.
- `membersWith(businessId, permission, account)` — active members holding that permission on that account. For approvals.
- `myAccess(actor)` — the actor's own assignments and effective permissions, for the frontend.

Rules: one query per call, joined, no per-row follow-ups. Deny when the member row is missing or disabled, the user is banned, the permission is not in the catalog, or the data cannot be read. Admin short-circuits to allowed. No caching across requests.

Names are a proposal; keep the four capabilities.

**6.2 Catalog** — `core/auth/domain/permission.ts`

Add the catalog keys from Permission catalog and a typed description of each (group, scope: `account` | `business`). Remove the business keys from the fixed `business:admin` list once every business use case calls `BusinessAccess`. `Authorize` stays as is for institution and platform actors.

**6.3 Team service** — `modules/customer_team`

Split the operations into one use case file each under `application/` as you touch them (the module file should only wire).

- Roles: `listRoles` returns real rows including Admin, each with its permission keys and `locked`. `createRole` and new `updateRole` accept name, description and permission keys; validate keys against the catalog. New `deleteRole` fails when the role is assigned or is Admin.
- Member access: replace `assignMemberRole` with `setMemberAssignments(memberId, assignments[])`, which replaces the member's full list after validating the Settled rules. Reject any change to the Admin's assignments and any attempt to assign the Admin role.
- Invites: `invite` takes `assignments[]` (required, non-empty) instead of `roleId`. Replace `assignInvitationRole` with `setInvitationAssignments`. `acceptInvitation` copies the assignments to the member.
- Guard: every write requires the actor to be the Admin of that business. Reads of team and roles require Admin or `team.view`. Replace the current `isActiveAdmin` check, which treats every active business user as Admin.
- Audit: extend `domain/audit_events.ts` with role updated, role deleted, member access changed, invitation access changed. Include before and after.
- Removing the virtual Admin: drop `adminRole`, `storedRoleId` and the `?? "admin"` fallbacks once Admin is a row.

**6.4 Accounts** — `modules/accounts`, `modules/linked_accounts`, `modules/transactions`

- Lists (`list_accounts_for_actor`, `list_linked_accounts`, `list_transactions`, balances): get `visibleAccounts(actor, "account.view")` (or `linkedAccount.view`) and filter in the query, before paging and totals.
- Single reads (`get_account_for_actor_by_id`, `get_account_details`, `get_linked_account`, `get_transaction`): load through the owning module, then `require`. On denial return the module's existing not-found error.
- Writes: `rename_account` → `account.manage` on that account. `start_account_opening` → `account.manage` with `all`. `start_connect` → `linkedAccount.manage` with `all`. `start_manage`, `disconnect_linked_account` → `linkedAccount.manage` on that linked account. `refresh_balance` → `linkedAccount.view`.

**6.5 Bill pay** — `modules/bill_pay`, after the async refactor

- `pay_bill`: `require(actor, "payment.initiateBillPayment", fundingAccountId)` before anything else. Then hand the request to approvals with the payment type and funding account. Until the approvals contract exists (Q3), keep the current execution path behind the permission check; do not invent an approval step.
- `get_bill_payment`: when the actor cannot view the funding account, return the payment without the account's name or numbers.
- `list_bills`, `get_bill`, `create_bill`, `open_bill`, `void_bill`: `bill.view` / `bill.manage`, business-wide. Do not add account filtering to bills (Q1).

**6.6 Other payments**

ACH, wire, USDC, internal transfer, linked-account deposit and withdrawal (`linked_accounts/application/prepare_deposit.ts`, `request_withdrawal.ts`, and the send-money and transfer use cases behind `effect/*-handlers.ts`): `require` the matching `payment.initiate*` key on the source account as the first step. The source-account picker data comes from `visibleAccounts` for that key.

**6.7 Recipients and invoicing**

Replace the existing `Authorize` calls with `BusinessAccess.require` using the catalog keys, business-wide. Do not add account filtering to invoices (Q2).

**6.8 Handlers** — `effect/*-handlers.ts`

Handlers stay thin: resolve the actor, parse input, call the use case, map the typed denial to `Forbidden` for business-wide permissions and to the existing not-found error for account reads. No `jsonUnsafe`.

# API contract

In `packages/frontyr-api/customer-team.ts`:

- `CustomerAccessRole`: replace `permissions: "admin"` with `permissions: string[]` (catalog keys) and add `locked: boolean`.
- New `CustomerRoleAssignment`: `{ roleId, accountScope: "all" | "selected", accountIds: [], linkedAccountIds: [] }`.
- `CustomerTeamMember` and `CustomerTeamInvitation`: replace `roleId` / `roleName` with `assignments: CustomerRoleAssignment[]`. Add `isOwner: boolean` on members.
- Endpoints: `PUT /roles/:id`, `DELETE /roles/:id`; `PUT /members/:id/assignments` replacing `/members/:id/role`; `PUT /invitations/:id/assignments` replacing `/invitations/:id/role`; `invite` payload takes `assignments`; `GET /catalog` returning groups, labels, keys and scope; `GET /me/access` returning the caller's assignments and effective keys per account.
- New conflict reasons: `role_in_use`, `role_locked`, `owner_locked`, `invalid_assignment`, `unknown_permission`.

For approvals (proposed, Q3): expose `BusinessAccess.require` and `BusinessAccess.membersWith` as an in-process service. No HTTP endpoint.

# Frontend work

In `apps/web-247-banking/src/areas/business`. Build on the merged pages; keep their layout, components and copy style. Captures are in `assets/`; the working prototype code is not part of the repo and must not be copied as production code.

| Screen            | File to change                                                           | What to build                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Capture                                                       |
| ----------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Team list         | `pages/team/team-page.tsx`, `team-presentation.tsx`                      | "Roles" column lists role names joined by commas. New "Accounts" column: "All accounts", one account name, or "N accounts". Mobile row shows roles and accounts on one line.                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `proposed-team-desktop`, `proposed-team-mobile`               |
| Roles list        | `pages/roles/supported-roles-page.tsx`                                   | New "Permissions" column: "All" for Admin, otherwise "N of 21".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `proposed-roles-desktop`                                      |
| Role page         | `pages/roles/role-detail-page.tsx`, `role-permissions.tsx`               | One collapsible section per catalog group (Chakra `Accordion`, several open at once). The header shows the group name and "N of M on · applies to the accounts chosen for each person / the whole business". Sections with nothing on start closed. One row with a switch per permission. "Review changes" and "Reset changes" buttons, disabled until something changes (D20).                                                                                                                                                                                                                                                       | `proposed-role-editor-desktop`, `proposed-role-editor-mobile` |
| Review dialog     | same                                                                     | Title "Save changes to {role}?", a line naming the affected people and that it applies right away, then Added and Removed lists. Buttons "Keep editing" and "Save changes".                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `proposed-role-review-desktop`                                |
| Admin role        | same                                                                     | Every switch on and disabled, with a line explaining Admin cannot be changed. No buttons.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `proposed-role-admin-desktop`                                 |
| Role create       | `pages/roles/role-create-page.tsx`                                       | Add the same permission cards under name and description.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | —                                                             |
| Member page       | `pages/team/member-detail-page.tsx`, new shared editor in `pages/roles/` | Replace the radio list with "Roles and accounts": one box per assignment containing, top to bottom: a Role select (Admin not offered); "Accounts" as a two-option radio group, "All current and future accounts" or "Specific accounts", with the checkbox list of bank and linked accounts shown indented only under "Specific accounts" (D17); "What this role allows", a `PermissionsList` of only the permissions that role grants, grouped by area (D18); "Remove role" (disabled on the last box). "Add role" below the boxes, then "Save changes" / "Reset changes". No Accounts dropdown and no separate per-account summary. | `proposed-member-access-desktop`, `-mobile`                   |
| Owner page        | same                                                                     | Read-only: Role "Admin", Accounts "All accounts", and a line that the owner is the only Admin and this cannot be changed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `proposed-member-owner-desktop`                               |
| Invite form       | `pages/team/invite-create-page.tsx`                                      | Replace the single role field with the same assignment editor and the line "Access starts when the person accepts the invitation." At least one row is required.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `proposed-invite-desktop`                                     |
| Invitation page   | `pages/team/invitation-detail-page.tsx`                                  | Same editor in place of the radio list.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | —                                                             |
| View-only account | `pages/accounts/[id].tsx`                                                | No alert and no change to the Access panel. Transfer is disabled with the tooltip "You don't have permission to move money from this account." when the person holds no payment permission on the account. The rename pencil is hidden without `account.manage`. Deposit stays available.                                                                                                                                                                                                                                                                                                                                             | `proposed-restricted-desktop`, `-mobile`                      |
| Hidden account    | same                                                                     | Existing "Account not found" state.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `proposed-not-available-desktop`                              |

Also:

- Load `GET /me/access` once after sign-in. Use it to hide navigation and actions the person cannot use (Send, Bill Pay, Transfer, Invoicing, Team) and to filter source-account pickers. This is a convenience; the backend check is the security boundary.
- For a non-Admin with `team.view`, Team and Roles pages render read-only: no Invite, Create role, switches or Save.
- For a person without `team.view`, hide the "User management" menu entry.
- Home totals and the accounts gate must use the filtered account list. A person with no viewable account still gets the app shell, with an empty state on Accounts instead of the account-opening flow.
- Follow `packages/247-banking-ui/CONVENTIONS.md`: links not `onClick` navigation, `textStyle` not font props, URL as state, field layout rules.

# Delivery order

Each step is one pull request or a small stack. Keep the app working after each.

1. **Tables and check.** Schema changes, migration, catalog, `BusinessAccess`, Admin as a row, guards switched from `isActiveAdmin` to "is the Admin". Blocked by Q4 only for the migration's handling of extra Admins.
2. **Roles and team.** Role permissions, several assignments per member and invite, API contract, and the Team, Roles, member, invite and invitation pages.
3. **Accounts.** Account, linked-account and transaction reads and writes; view-only and hidden states; `GET /me/access`; navigation and pickers.
4. **Bill pay.** After the payment async refactor. Approvals hand-over waits on Q3.
5. **Other payments.** ACH, wire, USDC, internal and linked transfers.
6. **Recipients, bills, invoicing.** Business-wide checks can ship with step 5. Any account filtering waits on Q1 and Q2.

# Acceptance tests

One behaviour per test. Backend tests are use-case integration tests; no handler tests.

Access check:

1. Pay on Operating plus view on Payroll allows a bill payment from Operating and denies one from Payroll.
2. `payment.initiateAch` alone denies a wire, a USDC payment, an internal transfer and a bill payment.
3. An `all` assignment covers an account opened after the assignment was made.
4. A `selected` assignment does not cover an account opened later.
5. `payment.approve` on Operating does not allow approving on Payroll.
6. Two assignments with the same business-wide permission grant it once; neither needs a matching account.
7. A disabled member is denied everything on the next request.
8. An unknown permission key is denied.
9. Admin is allowed everything, including a key added after the role was created.
10. `membersWith` returns only active members holding the permission on that account.

Team and roles:

11. A non-Admin cannot invite, cancel an invite, disable a member, change access or create, edit or delete a role, whatever roles they hold.
12. The Admin's assignments cannot be changed, and the Admin cannot be disabled.
13. Nobody can be given the Admin role.
14. A role that is assigned to a member cannot be deleted.
15. A role that is on a pending invite cannot be deleted.
16. Saving a member with no assignments is rejected.
17. Saving a `selected` assignment with no accounts is rejected.
18. Selecting an account of another business is rejected.
19. Removing a permission from a role denies it to its holders on their next request.
20. An invite grants nothing before acceptance.
21. On acceptance the member has exactly the invite's assignments.
22. Each role and access change writes an audit event with before and after.

Accounts and payments:

23. A hidden account is absent from the account list and from balance totals.
24. A hidden account returns the same not-found error as a non-existent id.
25. An account the person can view but not manage can be read and cannot be renamed.
26. `pay_bill` checks the funding account before any provider call.
27. A bill payment from a hidden account is returned without account details.

Migration:

28. The first member of a business becomes Admin on all accounts.
29. Each business gets the Admin role and the three starting roles.
30. An existing custom role keeps its name and has no permissions.
31. The migration fails when a business has extra Admins (until Q4 is answered).

Frontend: exercise the screens in Frontend work at desktop and 390 px width, with keyboard only, as the Admin, as a member with `team.view`, and as a member without it.

# Verification

```bash
pnpm format
pnpm check apps/api-badger apps/web-247-banking packages/247-banking-ui packages/frontyr-api
pnpm lint <changed files>
pnpm --filter=api-badger test <changed unit tests>
pnpm --filter=api-badger test:integration <changed integration tests>
pnpm --filter=api-badger db:validate
```

Run `frontyr-code-review` before asking for review. Update the spec when implementation shows a mismatch, then regenerate this file.

# Open questions — do not build past these

| #   | Question                                                                                                                                                          | What it blocks                                                       | Until answered                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Q1  | Are bills limited to selected accounts? A bill has no account until it is paid.                                                                                   | Account filtering of bills; a "pay from" column on bills.            | Bills are business-wide; only the payment checks the funding account. |
| Q2  | Are invoices limited to selected accounts? Each invoice has a destination account.                                                                                | Account filtering of invoices and of the destination-account picker. | Invoicing is business-wide.                                           |
| Q3  | What can approvals ask this feature? Proposed: `require` and `membersWith`. Owned by the approvals workstream, including whether the Admin needs approval at all. | The hand-over in `pay_bill` and other payment use cases.             | Keep the current execution path behind the permission check.          |
| Q4  | What happens to extra Admins that exist today? Invites default to Admin on master.                                                                                | The migration.                                                       | The migration fails when it finds one.                                |

Also not decided, raise if you hit them: transferring ownership to another person; what a non-Admin sees on Home when they have no viewable account beyond an empty state; whether `team.view` should exist at all for the first release.
