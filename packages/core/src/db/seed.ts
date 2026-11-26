// Local sample data: three members and a small tree of Frontyr specs. Safe to run twice.
import type { Actor } from "@specline/contract";
import * as Effect from "effect/Effect";
import { createDocument, decide, findDocument, requestReview, submitRevision } from "../documents.ts";
import { layer, query, schema } from "./index.ts";

const url = process.env.DATABASE_URL ?? "postgres://specline:specline@localhost:5434/specline";

const people = [
  { email: "ilse@frontyr.example", name: "Ilse Brandt", role: "admin" as const },
  { email: "tomas@frontyr.example", name: "Tomás Reyes", role: "admin" as const },
  { email: "noor@frontyr.example", name: "Noor Haddad", role: "member" as const },
  // The account behind "Continue as demo user" (DEMO_SIGN_IN). Same email as in apps/api/src/worker.ts.
  { email: "demo@specline.local", name: "Demo User", role: "admin" as const },
];

const doc = (front: Record<string, string>, readable: string, handoff = "") =>
  `---\n${Object.entries(front).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n\n${readable.trim()}\n${handoff ? `\n<!-- agent-handoff -->\n\n${handoff.trim()}\n` : ""}`;

const transferApprovals = doc(
  { title: "Transfer approvals", parent: "transfers", summary: "Transfers above a company's limit need a second person to approve them." },
  `
# Overview
A company sets a limit. Any transfer above it is held until a second person with the right permission approves it. The person who created the transfer cannot approve it.

Approvers see held transfers in one place, with who created each one, the amount, the recipient and when it is due to be sent.

## Goals
- No transfer above the limit leaves the account on one person's say.
- An approver can decide in under a minute, on desktop or phone.
- The creator always knows where a held transfer stands.

# Problem
Today anyone who can create a transfer can send it. Finance teams work around this by sharing one login for payments or by keeping large transfers outside the app.

> "Anything over fifty thousand I do at the branch, because I want a second signature on it."

# Behaviour
| When | Frontyr does |
| --- | --- |
| A transfer above the limit is created | Holds it as "Waiting for approval" and notifies everyone who can approve. |
| An approver approves | Sends the transfer, or schedules it if it has a future date. |
| An approver declines | Cancels the transfer and shows the creator the approver's note. |
| Nobody decides before the send date | Does not send. Reminds approvers the day before and on the day. |

# Open questions
- Does a recurring transfer need approval once, or every time it runs?
`,
  `
# Data
| Field | Type | Notes |
| --- | --- | --- |
| \`company.approval_limit\` | money, nullable | Null means approvals are off. |
| \`approval.state\` | enum | \`waiting\`, \`approved\`, \`declined\`, \`cancelled\` |
| \`approval.decided_by\` | user id, nullable | Must differ from \`requested_by\`. |

# Rules
- A transfer is held when \`amount > company.approval_limit\`. Equal to the limit is not held.
- \`decided_by\` can never equal \`requested_by\`, including for administrators.
- A held transfer is never sent by the scheduler.

# Acceptance checks
- A transfer one cent above the limit is held; one at the limit is sent.
- The creator cannot approve their own transfer.
- An undecided transfer is not sent on its date, and both reminders arrive.
`,
);

const seed = Effect.gen(function* () {
  yield* query((db) => db.insert(schema.members).values(people).onConflictDoNothing());
  const rows = yield* query((db) => db.select().from(schema.members));
  const actor = (email: string, viaAgent = false): Actor => {
    const m = rows.find((r) => r.email === email)!;
    return { memberId: m.id, name: m.name, role: m.role, viaAgent, clientName: viaAgent ? "Claude Code" : null };
  };
  const ilse = actor("ilse@frontyr.example");
  const ilseAgent = actor("ilse@frontyr.example", true);
  const tomas = actor("tomas@frontyr.example");
  const noorAgent = actor("noor@frontyr.example", true);

  const exists = yield* Effect.option(findDocument("frontyr"));
  if (exists._tag === "Some") return "Sample documents already exist.";

  yield* createDocument(ilse, doc({ title: "Frontyr", summary: "What the product is and who it is for." }, "# Overview\nBanking for small companies: accounts, transfers and cards for the people who run them."));
  yield* createDocument(ilse, doc({ title: "Transfers", parent: "frontyr", summary: "Send money between own accounts and to other people." }, "# Overview\nEverything about moving money out of a Frontyr account."));
  yield* createDocument(tomas, doc({ title: "Accounts", parent: "frontyr", summary: "Balances and activity for every account a company holds." }, "# Overview\nOne place for every account a company holds."));

  const linked = yield* createDocument(ilseAgent, doc({ title: "Linked accounts", parent: "accounts", summary: "See accounts held at other banks next to Frontyr ones." }, "# Overview\nConnect accounts at other banks and see them next to Frontyr accounts.\n\n# Behaviour\nBalances refresh every four hours.", "# Data\nOne `linked_account` per connection, with the provider's id and the last refresh time."));
  yield* requestReview(ilseAgent, linked.id, ["tomas@frontyr.example"]);
  yield* decide(tomas, linked.id, "approved");

  const approvals = yield* createDocument(ilseAgent, transferApprovals);
  yield* submitRevision(ilseAgent, approvals.id, transferApprovals.replace("in under a minute", "in under a minute, with one action"));
  yield* requestReview(ilseAgent, approvals.id, ["tomas@frontyr.example", "noor@frontyr.example", "demo@specline.local"]);

  yield* createDocument(noorAgent, doc({ title: "Card controls in other banking apps", type: "research", parent: "frontyr", summary: "How six banking apps let people freeze cards and set limits." }, "# Findings\nFive of six apps let people freeze a card in two taps.\n\n# Sources\nApp store reviews and our own walkthroughs."));
  return "Sample documents created.";
});

const message = await Effect.runPromise(seed.pipe(Effect.provide(layer(url))) as Effect.Effect<string, unknown, never>);
console.log(message);
