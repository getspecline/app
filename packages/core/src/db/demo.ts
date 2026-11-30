// The showcase set for one workspace: a tree of payment specs and research in every status, with
// comment threads, written through the same core functions the app and agents use.
// The documents are the Markdown files in packages/core/demo; this file says who writes, reviews
// and comments on each one. Run it with the `demo:seed` script.
import { readFileSync } from "node:fs";
import { type Actor, type Part, mentionToken } from "@specline/contract";
import { findQuote, parseSpecFile } from "@specline/markdown";
import { and, asc, eq, isNull } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { reply, setResolved, startThread } from "../comments.ts";
import { createDocument, decide, findDocument, rejectDocument, requestReview, slugify } from "../documents.ts";
import { inviteMember } from "../members.ts";
import { type Db, query, schema, transaction } from "./index.ts";

const DEMO_DIR = new URL("../../demo/", import.meta.url);

/** Fictional teammates, added only when the workspace has nobody besides its admin. */
const TEAMMATES = [
  { email: "ines.okafor@example.com", name: "Ines Okafor" },
  { email: "tomas.reyes@example.com", name: "Tomás Reyes" },
] as const;

interface Cast {
  /** The workspace's admin, who owns most documents. */
  admin: Actor;
  /** The admin's coding agent, which writes their specs. */
  adminAgent: Actor;
  /** The reviewer and main commenter. */
  mate: Actor;
  mateAgent: Actor;
  /** A second teammate, or the reviewer again when the workspace has only one. */
  other: Actor;
}

interface DemoDocument {
  /** File name in packages/core/demo. */
  file: string;
  /** Writes the document and moves it to its status. Gets the document's Markdown and slug. */
  play: (cast: Cast, doc: { markdown: string; slug: string }) => Effect.Effect<unknown, unknown, Db>;
}

const viaAgent = (actor: Actor): Actor => ({ ...actor, viaAgent: true, clientName: "Claude Code" });

/** A person's selection of `text` in one section, as the web app sends it. Fails loudly if the text is not there. */
const quote = (markdown: string, part: Part, section: string, text: string) => {
  const found = parseSpecFile(markdown).sections.find((s) => s.part === part && s.key === section);
  const q = found && findQuote(found.markdown, text);
  if (!q) throw new Error(`The demo quote "${text}" is not in ${part}/${section}.`);
  return q;
};

const comment = (actor: Actor, slug: string, input: { part: Part; section: string; body: string; quote?: string }, markdown: string) =>
  startThread(actor, slug, {
    part: input.part,
    section: input.section,
    body: input.body,
    ...(input.quote ? { quote: quote(markdown, input.part, input.section, input.quote) } : {}),
  });

/** Written by `author`, reviewed and approved by `reviewer`. */
const approved = (author: Actor, reviewer: Actor, markdown: string, slug: string) =>
  Effect.gen(function* () {
    yield* createDocument(author, markdown);
    yield* requestReview(author, slug, [reviewer.memberId]);
    yield* decide(reviewer, slug, "approved");
  });

export const DEMO_DOCUMENTS: ReadonlyArray<DemoDocument> = [
  {
    file: "payments.md",
    play: (c, { markdown, slug }) => approved(c.adminAgent, c.mate, markdown, slug),
  },
  {
    file: "payment-approvals.md",
    play: (c, { markdown, slug }) =>
      Effect.gen(function* () {
        yield* createDocument(c.adminAgent, markdown);
        const names = yield* comment(
          c.mate,
          slug,
          {
            part: "design",
            section: "behaviour",
            quote: "with the approvers' names and the time left",
            body: "Every approver's name, or a count? At Northwind's size this list could be eight people.",
          },
          markdown,
        );
        yield* reply(c.admin, names.id, "Names up to three, then \"+5 more\". I'll make sure the Use Cases say so.");
        yield* setResolved(c.mate, names.id, true);

        const expiry = yield* comment(
          c.admin,
          slug,
          {
            part: "design",
            section: "decisions",
            quote: "7 days, then it expires and nothing is sent.",
            body: `${mentionToken(c.other.memberId)} can you check with Money movement that 7 days is fine for wires held over a month-end?`,
          },
          markdown,
        );
        yield* reply(c.other, expiry.id, "Checked with them: 7 days is fine, month-end has no special handling on their side.");

        const sms = yield* comment(
          c.mate,
          slug,
          {
            part: "implementation",
            section: "security",
            quote: "approving requires a passkey or SMS code from the last 15 minutes",
            body: "SMS codes are weak against SIM swaps. Can we require a passkey for approvals over $50,000?",
          },
          markdown,
        );
        yield* reply(c.adminAgent, sms.id, "Kept SMS for now: 40% of approvers have no passkey yet. Passkey-only for large amounts is noted for Approval thresholds.");
        yield* setResolved(c.admin, sms.id, true);

        yield* requestReview(c.adminAgent, slug, [c.mate.memberId]);
        yield* decide(c.mate, slug, "approved");
      }),
  },
  {
    // Waits for the admin: their teammate's agent wrote it and asked them.
    file: "approval-thresholds.md",
    play: (c, { markdown, slug }) =>
      Effect.gen(function* () {
        yield* createDocument(c.mateAgent, markdown);
        yield* requestReview(c.mateAgent, slug, [c.admin.memberId]);
      }),
  },
  {
    file: "approver-delegation.md",
    play: (c, { markdown }) => createDocument(c.adminAgent, markdown),
  },
  {
    file: "competitor-approval-flows.md",
    play: (c, { markdown, slug }) => approved(c.mateAgent, c.admin, markdown, slug),
  },
  {
    // Changes requested: the reviewer's threads stay open.
    file: "scheduled-bill-payments.md",
    play: (c, { markdown, slug }) =>
      Effect.gen(function* () {
        yield* createDocument(c.adminAgent, markdown);
        yield* requestReview(c.adminAgent, slug, [c.mate.memberId]);
        const reminder = yield* comment(
          c.mate,
          slug,
          {
            part: "design",
            section: "behaviour",
            quote: "The business day before, 13:00 Eastern",
            body: "13:00 Eastern is 10:00 for our West Coast customers and they top up accounts in the afternoon. Is one reminder the day before enough, or do we also want one on the morning of the send date?",
          },
          markdown,
        );
        yield* reply(c.admin, reminder.id, "Fair point. Adding a second reminder at 06:00 Pacific on the send date, only when the balance still looks short.");
        yield* comment(
          c.mate,
          slug,
          {
            part: "design",
            section: "decisions",
            quote: "skip the payment and tell the initiator and the Admin",
            body: "Skipping means the supplier is paid late with nobody acting. Could we retry once more on the next business day before we give up?",
          },
          markdown,
        );
        yield* comment(
          c.other,
          slug,
          {
            part: "implementation",
            section: "data",
            body: "When someone edits the send date of a repeating schedule, does `next_send_date` move for all later occurrences or only this one? The Data tab does not say.",
          },
          markdown,
        );
        yield* decide(
          c.mate,
          slug,
          "changes_requested",
          "Close. Please cover a next-day retry when funds are short, and what happens when the approver is slow: a payment due Friday that is approved on Monday.",
        );
      }),
  },
  {
    file: "payee-verification.md",
    play: (c, { markdown, slug }) => approved(c.adminAgent, c.mate, markdown, slug),
  },
  {
    file: "same-day-ach-by-default.md",
    play: (c, { markdown, slug }) =>
      Effect.gen(function* () {
        yield* createDocument(c.adminAgent, markdown);
        yield* rejectDocument(
          c.admin,
          slug,
          "Not this year. Absorbing the fee costs about $41,000 a month, and only 2 of 12 finance leads said speed was a problem. We'll revisit after the 2027 pricing review.",
        );
      }),
  },
  {
    // Also waits for the admin.
    file: "finance-team-interviews.md",
    play: (c, { markdown, slug }) =>
      Effect.gen(function* () {
        yield* createDocument(c.mateAgent, markdown);
        yield* requestReview(c.mateAgent, slug, [c.admin.memberId]);
      }),
  },
];

/** The Markdown of one demo document and the slug its title gives it. */
export const readDemoDocument = (file: string) => {
  const markdown = readFileSync(new URL(file, DEMO_DIR), "utf8");
  const title = parseSpecFile(markdown).frontmatter.title;
  if (typeof title !== "string") throw new Error(`${file} has no title.`);
  return { markdown, slug: slugify(title), title };
};

const actorOf = (member: typeof schema.members.$inferSelect): Actor => ({
  workspaceId: member.workspaceId,
  memberId: member.id,
  name: member.name,
  role: member.role,
  viaAgent: false,
  clientName: null,
});

export type DemoSeedResult =
  | { kind: "no-admin" }
  | { kind: "seeded"; admin: string; teammates: string[]; invited: string[]; created: string[]; skipped: string[] };

/**
 * Fills one workspace with the showcase set. Uses its active admin (preferring one who has signed in)
 * and its other members; adds fictional teammates only when there are none. A document whose slug
 * already exists is skipped, so running it again adds nothing.
 */
export const seedDemo = (workspaceId: string, log: (line: string) => void = () => {}) =>
  Effect.gen(function* () {
    const active = () =>
      query((db) =>
        db
          .select()
          .from(schema.members)
          .where(and(eq(schema.members.workspaceId, workspaceId), isNull(schema.members.removedAt)))
          .orderBy(asc(schema.members.createdAt), asc(schema.members.email)),
      );
    const people = yield* active();
    const adminRow = [...people].filter((m) => m.role === "admin").sort((a, b) => Number(!a.userId) - Number(!b.userId))[0];
    if (!adminRow) return { kind: "no-admin" } as DemoSeedResult;
    const admin = actorOf(adminRow);

    const invited: string[] = [];
    let others = people.filter((m) => m.id !== adminRow.id);
    if (others.length === 0) {
      for (const mate of TEAMMATES) {
        yield* inviteMember(admin, { ...mate, role: "member" });
        invited.push(mate.name);
      }
      others = (yield* active()).filter((m) => m.id !== adminRow.id);
    }
    const mate = actorOf(others[0]!);
    const other = actorOf(others[1] ?? others[0]!);
    const cast: Cast = { admin, adminAgent: viaAgent(admin), mate, mateAgent: viaAgent(mate), other };

    const created: string[] = [];
    const skipped: string[] = [];
    for (const doc of DEMO_DOCUMENTS) {
      const { markdown, slug } = readDemoDocument(doc.file);
      const exists = yield* findDocument(admin, slug).pipe(
        Effect.as(true),
        Effect.catchTag("NotFound", () => Effect.succeed(false)),
      );
      if (exists) {
        skipped.push(slug);
        log(`Skipped ${slug}: a document with that slug is already in this workspace.`);
        continue;
      }
      // One document at a time, all or nothing.
      yield* transaction(doc.play(cast, { markdown, slug }));
      created.push(slug);
      log(`Created ${slug}.`);
    }
    return { kind: "seeded", admin: admin.name, teammates: [...new Set([mate.name, other.name])], invited, created, skipped } as DemoSeedResult;
  });
