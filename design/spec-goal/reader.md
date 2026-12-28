# Permissioning

*Draft based on revision 3 · [4 open questions](#open-questions) · [20 decisions](#decisions)*

## 01 Why we need this

Today, members can hold only one role. Every role grants full access to all accounts. **Owners need to delegate payments on one account without granting the same rights on others.**

Members will be able to hold multiple roles, each with its own account scope. Bill pay adopts the new checks first. Approval policy and access for bank and platform staff remain unchanged.

<!-- refs D1 D16 -->

## 02 How it works

A **role** grants a set of actions. An **assignment** binds one role to a member or pending invitation and defines which accounts it covers.

A member can use any of their assignments, but **the action and the account must match the same assignment**. Business-wide permissions apply once, regardless of account selection.

| Role | Assigned accounts | Can pay bills? |
| --- | --- | --- |
| Payments operator | Operating, Tax reserve | Yes, from either |
| Bookkeeper | Payroll | No |

A member with both roles can view Payroll. Neither assignment allows bill payments from Payroll.

<!-- refs R1 R6 D3 -->

## 03 Creating and managing roles

Only the business owner can create, edit or assign roles.

### Who holds Admin?

The first member becomes the owner and sole **Admin**, with every current and future permission on every current and future account.

The Admin assignment is locked. Nobody can change, remove or reassign it, or disable the owner. Ownership transfers are out of scope.

Only the owner can invite or disable members, cancel invitations and grant approval permissions. User administration and customer identification remain exclusive to Admin.

<!-- refs R9 R11 R12 R13 D5 D6 -->

### Starter roles

Every business gets three editable roles. Owners can rename, customize or delete unused roles and create new ones. Creating a role grants no access until it is assigned.

| Role | Default capabilities |
| --- | --- |
| Payments operator | Initiate bill payments, ACH payments and internal transfers. Create and archive recipients. |
| Approver | Approve payments subject to policy. No payment initiation. |
| Bookkeeper | Create and void bills. Manage invoices. No payment initiation or approval. |

All three include read access to bank accounts within scope, recipients and bills.

<!-- refs D2 -->

### Permission groups

Accounts and Payments use the assignment’s account scope. Recipients, Bills, Invoicing and User management apply business-wide. Account filtering for bills and invoices is [still open](#open-questions).

<details>
<summary>Permission catalog · 20 keys and starter role defaults</summary>

#### Accounts

| Action | Key | Starter roles |
| --- | --- | --- |
| View accounts, balances and transactions | `account.view` | All three |
| View linked-account balances | `linkedAccount.view` | None |
| Open and rename accounts | `account.manage` | None |
| Connect and disconnect linked accounts | `linkedAccount.manage` | None |

#### Payments

| Action | Key | Starter roles |
| --- | --- | --- |
| Initiate ACH payments | `payment.initiateAch` | Payments operator |
| Initiate domestic wires | `payment.initiateWire` | None |
| Initiate USDC payments | `payment.initiateUsdc` | None |
| Initiate bill payments | `payment.initiateBillPayment` | Payments operator |
| Initiate internal transfers | `payment.initiateInternalTransfer` | Payments operator |
| Initiate transfers from linked accounts | `payment.initiateLinkedTransfer` | None |
| Approve payments | `payment.approve` | Approver |

#### Recipients

| Action | Key | Starter roles |
| --- | --- | --- |
| View recipients and payment methods | `recipient.view` | All three |
| Create and archive recipients | `recipient.manage` | Payments operator |
| Add and edit payment methods | `paymentMethod.manage` | None |

#### Bills

| Action | Key | Starter roles |
| --- | --- | --- |
| View bills | `bill.view` | All three |
| Create and void bills | `bill.manage` | Bookkeeper |

#### Invoicing

| Action | Key | Starter roles |
| --- | --- | --- |
| View invoices, customers and items | `invoice.view` | Bookkeeper |
| Create, mark paid and cancel invoices | `invoice.manage` | Bookkeeper |
| Edit items and invoice settings | `invoiceSettings.manage` | None |

#### User management

| Action | Key | Starter roles |
| --- | --- | --- |
| View team members and roles | `team.view` | None |

[Full descriptions and replaced permission keys](permissioning.md#what-a-role-grants)

</details>

### Editing a role

Group permission switches by product area. Show the scope and enabled count for each group. Groups with no grants start collapsed. Multiple groups can stay open.

Enable **Review** and **Reset** only after a change. Review lists added and removed permissions and the affected members. If the role has changed since the editor loaded it, reject the save and require a fresh review.

<!-- gallery roles -->

![Dialog listing the added permission and the affected person](../spec-v2/files/13e1c3d4-a84c-4255-a29d-9d8dfaad7c68 "Proposed · review dialog · desktop")

[All proposed screens for this flow](permissioning.md#create-a-role-and-review-its-impact)

<!-- end -->

<!-- refs D20 -->

## 04 Giving someone access

The owner assigns roles on the member page or when creating or editing an invitation. Invitations no longer default to Admin. Saving requires at least one role.

### Which accounts does a role cover?

Show each role’s granted actions and account selection together. For specific accounts, use one checklist for bank and linked accounts. Allow additional roles on the same page.

| Account scope | Accounts covered | When a new account opens |
| --- | --- | --- |
| All current and future accounts | Every account in the business | Automatically included |
| Specific accounts | Only the selected accounts | Excluded until explicitly added |

A specific selection must contain at least one account. The role and every selected account must belong to the same business as the member or invitation. The same role may appear with different selections. Reject exact duplicates.

<!-- refs R3 R4 R16 R17 R18 D4 D17 D18 -->

<!-- gallery assignments -->

![Member page for Alex Morgan with two role boxes, each showing the role, the accounts choice and what the role allows](../spec-v2/files/3c232b0e-1836-4d99-b5ed-a2b674c3fc02 "Proposed · member access · desktop")

[All proposed screens for this flow](permissioning.md#assign-a-role-or-send-an-invitation)

<!-- end -->

### What if access changes before acceptance?

A pending invitation grants no access. Acceptance uses the assignments saved at that moment.

1. Drop each assignment whose role or selected account no longer exists.
2. If any remain, copy them to the new member in one transaction.
3. If none remain, return a conflict. The owner must send a new invitation.

<!-- refs R20 R21 D7 -->

## 05 What teammates can see and do

### What can a member see?

| Access | Expected behavior |
| --- | --- |
| Can view the account but cannot transfer or rename | Show balances, transactions and deposit options. Disable Transfer with a keyboard-accessible explanation. Hide the rename control. |
| Cannot view the account | Exclude it from lists, pickers, counts and totals. Direct links return “Account not found”, identical to a missing account. Redact funding account details on visible payments. |
| No visible accounts | Keep the app shell and show the Accounts empty state. Do not start account opening. |

For a visible account, disable unavailable primary actions and hide unavailable secondary actions. Keep the Access panel unchanged and omit warning banners.

<!-- gallery visibility -->

![Payroll account page with the Transfer button disabled and a tooltip saying the person has no permission to move money from this account](../spec-v2/files/cfedf94c-7b61-492b-9885-9f70e2cb2844 "Proposed · account without payment permission · desktop")

[All proposed screens for this flow](permissioning.md#explain-a-restriction-without-exposing-an-account)

<!-- end -->

<!-- refs R23 R24 R25 R27 D9 D19 -->

### Who can add an account?

Opening a bank account requires `account.manage` on an all-accounts assignment. Connecting a linked account requires `linkedAccount.manage` on an all-accounts assignment. A specific selection cannot cover an account that does not exist yet.

### Who can inspect the team?

The Team list shows all roles per member and either “All accounts”, a single account name or a count. The Roles list shows permission counts.

Members with `team.view` can inspect the team, role definitions and assignments. Hide invitation, edit and save controls. Other non-Admin members have no User management entry. [Release timing for read-only access remains open.](#other-follow-ups)

<!-- gallery team -->

![Team page listing four people with their roles, accounts and status](../spec-v2/files/72f29d82-9db2-4911-9355-05009e620a45 "Proposed · Team members · desktop")

[All proposed screens for this flow](permissioning.md#find-a-teammates-access)

<!-- end -->

## 06 Payments and approvals

**Paying a bill requires permission on the funding account.** Managing bills alone is insufficient. The funding account is chosen at payment time. Before contacting the provider, `pay_bill` checks `payment.initiateBillPayment` on that account.

- **Denied.** Stop before provider contact, approval or execution. For a hidden account, return the same not-found error as for a missing account.
- **Granted.** Continue through the existing payment flow. The proposed hand-off to Approvals depends on [Q3](#q3--what-can-the-approvals-service-ask).

<!-- refs R26 D14 D15 -->

### Payment types

ACH, domestic wires, USDC, bill payments, internal transfers and linked-account transfers each require a separate initiation permission. For internal transfers, check the source account and require visibility of the destination.

### Approval eligibility

Approval requires `payment.approve` on the funding account. This permission grants no initiation rights. The eligibility lookup returns only active members with that grant on that account.

Approvals applies thresholds, exemptions, required counts and self-approval rules. It owns pending payments and may narrow the eligible set further. The treatment of the owner is part of Q3.

<!-- refs R2 R5 R10 -->

## 07 Changing and revoking access

**Changes take effect on the next request**, including requests from an existing session.

| Change | Effect |
| --- | --- |
| Remove an assignment | The member keeps any access granted by other assignments. At least one assignment must remain. |
| Edit a role | All holders gain or lose the changed grants within their existing account scopes. Account selections stay unchanged. |
| Disable a member | Deny every request, even with an active session. |
| Delete a role | Reject deletion while any member or pending invitation holds it. |
| Close or disconnect an account | Retain the account selection on the assignment. |

### What gets recorded?

Record every role and access change in the audit trail with the actor, affected records and before and after values. Roles have no separate version history.

### Do new permissions change existing roles?

New permission keys default to off for existing custom roles. Revising a starter template leaves existing businesses’ roles unchanged.

<!-- refs R7 R14 R15 R19 R22 D8 D10 D11 -->

## 08 Existing customers

**Stop migration if a business has additional Admins.** Under the current model, a member without a role row has Admin access. Any such member other than the earliest member blocks migration until [Q4](#q4--which-roles-should-additional-admins-receive) is resolved.

Migrate all businesses without a per-business switch or fallback to the old access model. Apply the following changes in one transaction per business.

| Existing record | Migration |
| --- | --- |
| Earliest member by `created_at` | Create the locked Admin role and assign it to this member on all accounts. |
| Business | Create the three starter roles with their default grants. Skip names already in use. |
| Custom role | Retain its name and description. Start with **no permissions**. |
| Member with a custom role | Keep the assignment with all-account scope. Scope alone grants no actions. |

Bill pay integration depends on completion of the asynchronous payment refactor.

<!-- refs R28 R29 R30 R31 D12 -->

## 09 Open questions & decisions

[4 open questions](#open-questions) · [20 decisions](#decisions)

### Open questions

#### Q1 · Should access to bills depend on the account?

A bill belongs to the business and a recipient. It has no funding account until payment. Filtering earlier would require a new “pay from” field.

**For now**, keep bills business-wide. Check the funding account at payment. Defer the field and the bill filter.

#### Q2 · Should invoices follow the destination account?

Invoices already display their destination account and routing numbers. Customers, items and settings have no account. Filtering invoices would require no new table.

**For now**, keep invoicing business-wide. Defer filtering both invoices and the destination picker.

#### Q3 · What can the approvals service ask?

The proposal offers two read-only lookups. Can this person act on this account? Which active members have approval permission here? The approvals team still needs to confirm the interface and decide how its policy treats the owner.

**For now**, keep execution behind the access check. Defer the new hand-off for bill pay and the other payment flows.

#### Q4 · Which roles should additional Admins receive?

An additional Admin could lose full access when the business moves to a single owner. No replacement role has been agreed.

**For now**, stop migration if a business has additional Admins. Never pick a replacement automatically.

#### Other follow-ups

Confirm the timing of read-only team access, the Home experience for members with no visible accounts, and how ownership transfers might work later.

The [order of the Admin check](#security) also needs technical clarification.

### Decisions

These decisions come from revision 3. Where a decision sets the direction but the hand-off is still open, the interim rule above applies.

#### Roles and ownership

| ID | Decision |
| --- | --- |
| D5 | The first member is the sole Admin. Nobody can disable, remove or reassign the owner. |
| D6 | Only the owner can administer roles, invitations, access and approval permissions. |
| D2 | Start with three editable roles alongside the locked Admin role. [Migration](#08-existing-customers) skips names already in use. |
| D20 | Group permission switches by product area. Each group can be opened independently. |

#### Assignments and invitations

| ID | Decision |
| --- | --- |
| D3 | Combine the grants from several assignments. Each grant keeps its own account scope. |
| D4 | Allow all current and future accounts or a fixed selection of bank and linked accounts. |
| D17 | Choose accounts inside each role box using a single checklist. |
| D18 | Show what each role grants beside the assignment. Omit a separate account summary. |
| D7 | Set access when inviting someone. Activate it only on acceptance. |

#### Changes and visibility

| ID | Decision |
| --- | --- |
| D8 | Recheck access on every request, including requests from existing sessions. |
| D9 | Return the ordinary not-found response for hidden accounts. A forbidden response would disclose their existence. |
| D19 | Explain disabled primary actions on the control. Hide unavailable secondary actions. |
| D10 | Audit changes instead of versioning roles. New keys default to off for existing custom roles. |
| D11 | Block deletion of assigned roles. Keep selected accounts on the assignment after closure. |

#### Scope, payments and rollout

| ID | Decision |
| --- | --- |
| D1 | Limit the change to business users. Staff access stays unchanged. |
| D14 | Approvals owns payment policy, including whether approval is required. |
| D15 | Approvals will trigger execution. Keep the existing path until [Q3](#q3--what-can-the-approvals-service-ask) is resolved. |
| D16 | Integrate bill pay first, after the asynchronous payment refactor. |
| D12 | Use one migration without per-business switches or fallback. Additional Admins block migration under [Q4](#q4--which-roles-should-additional-admins-receive). |
| D13 | Store Admin as a locked role assignment. No separate owner field is needed. |

## Architecture

The team module owns roles, assignments, invitations and audit events. Account and payment use cases call `BusinessAccess` before acting. HTTP handlers identify the caller and parse input. The web app uses effective permissions to decide which controls to show.

<!-- figure access -->

```mermaid
flowchart TD
  U["Use case calls BusinessAccess.require(actor, key, account?)"] --> R{"Read current grants in one joined query?"}
  R -->|Read error| X["Deny · typed failure"]
  R -->|OK| M{"Active member of this business?"}
  M -->|No| X
  M -->|Yes| K{"Registered key?"}
  K -->|No · R8| X
  K -->|Yes| A{"Admin?"}
  A -->|Yes| Y["Allow · continue to product rules"]
  A -->|No| T{"Which scope applies?"}
  T -->|Business| B["Any assignment grants the key"]
  T -->|Existing account| C["One assignment grants the key and covers the account"]
  T -->|Open or connect| D["One assignment grants the key and has all scope"]
  B --> G{"At least one matching assignment?"}
  C --> G
  D --> G
  G -->|Yes| Y
  G -->|No| X
```

<!-- end -->

The [order of the Admin and catalog checks](#security) remains open. Passing this check allows the use case to continue. Payment policy still applies.

#### Proposed service interface

| Operation | Result |
| --- | --- |
| `require(actor, permission, account?)` | Success or a typed denial. Account actions require an account ID except for opening and connecting accounts. |
| `visibleAccounts(actor, permission)` | All accounts or the matching bank and linked account IDs. |
| `membersWith(businessId, permission, account)` | Active members with the requested permission on that account. |
| `myAccess(actor)` | Current assignments and effective permissions for the caller. |

The operation names are provisional. Approvals retains its policy data and would trigger execution after Q3. The current executor stays in place until then.

See the [module map](permissioning.md#map-changes-to-modules) and [five request sequences](permissioning.md#follow-a-request).

## Data model

The primary key moves from `member_id` or `invitation_id` to a new assignment `id`. Each member or invitation can now hold several roles, each with its own `account_scope`.

<!-- figure schema -->

```mermaid
erDiagram
  businesses {
    id id PK
  }
  auth_user {
    id id PK
    enum role "meaning changes"
  }
  auth_organization_member {
    id id PK
    id user_id FK
    text role "unused"
  }
  auth_organization_invitation {
    id id PK
    id inviter_id FK
    id invited_user_id FK
  }
  customer_access_role {
    id id PK
    id business_id FK
    enum kind "new: admin or custom"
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
  }
  linked_accounts {
    id id PK
    id business_id FK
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
```

<!-- end -->

**Three tables change structure.** Both assignment tables gain an ID and scope. Roles gain `kind` (admin or custom). **Five tables are new.** One stores permission keys per role. Four link member or invitation assignments to bank or linked accounts for `selected` scope only.

Admin uses a locked role with an all-accounts assignment and no permission rows. A partial unique index allows one Admin role per business. Under the business lock, enforce a single Admin assignment, matching business IDs and valid selections.

`auth_user.role` identifies business users. `auth_organization_member.role` stays unused. No table or column is dropped.

<!-- refs D13 -->

See [all 17 relationships](permissioning.md#data), [constraints](permissioning.md#keys-cascades-and-business-locks) and [column definitions](permissioning.md#customer_access_role).

## Security

Enforce access inside every business use case. Deny missing, disabled, suspended, removed, banned or cross-business members. Deny on read errors. Read current assignments in one joined query per call. Never rely on session grants, token snapshots or cross-request caches.

Filter accounts before pagination, counting or summing balances. Exclude hidden account details from payment responses. Keep `organizationUser.create`, `organizationUser.update`, role administration and `customerIdentification.*` exclusive to Admin.

**Open technical issue.** R8 rejects unknown keys. The original access flow allows Admin before validating the key. Confirm the ordering for unknown keys. Newly registered keys are already granted to Admin.

<!-- refs R8 -->

#### Verification

Cover each backend behavior with a separate use-case integration test. Handler tests are outside this scope. Include denied requests from stale sessions, attempts to combine grants across assignments and hidden-account responses.

Test the Team, role, assignment and restricted-account screens by keyboard at desktop width and 390 px. Repeat as the owner, a member with `team.view` and a member without it.

<!-- refs R32 -->
