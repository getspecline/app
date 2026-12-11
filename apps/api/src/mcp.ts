import { createMcpHandler, McpServer, type StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { type Actor, type CommentThread, type DocumentView, AGENT_GUIDE, AGENT_INSTRUCTIONS, SPEC_FORMAT, lintSpec, mentionsAsText, mentionToken } from "@specline/contract";
import {
  type agentMembers,
  createDocument,
  finishWriting,
  getDocument,
  setOutline,
  startWriting,
  writeSection,
  listThreads,
  reply,
  startThread,
  getTree,
  listMembers,
  recordAgentUse,
  reportProgress,
  fileType,
  requestReview,
  searchDocuments,
  submitRevision,
} from "@specline/core";
import { type Database, Db } from "@specline/core/db";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";
import { signUploadToken, UPLOAD_LINK_SECONDS } from "./upload-token.ts";

/** Effect Schema in, Standard Schema with JSON Schema out: what the MCP SDK takes for tool inputs. */
const input = <S extends Schema.Top>(schema: S): StandardSchemaWithJSON<S["Encoded"], S["Type"]> =>
  Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(schema as never)) as never;

const text = (value: string) => ({ content: [{ type: "text" as const, text: value }] });

/** Appends diagram naming problems to a save confirmation, so the agent fixes them in its next revision. */
const withDiagramNotes = (saved: string, markdown: string) => {
  const notes = lintSpec(markdown);
  return notes.length
    ? `${saved}\n\nDiagram names to fix (they make diagrams hard to read; submit a revision with shorter names):\n${notes.map((n) => `- ${n}`).join("\n")}`
    : saved;
};
const json = (value: unknown) => text(JSON.stringify(value, null, 2));

const Part = Schema.Literals(["design", "implementation", "instructions"]);
const STEP_HELP =
  "researching (reading code or docs), outlining, writing (a tab for the first time), revising (an earlier tab), checking (re-reading the whole spec), waiting (for the person you work for)";

/** Where upload links point and what signs them: the server's base URL and auth secret. */
export interface UploadLinks {
  baseURL: string;
  secret: string;
}

/** A file name as one shell word: as it is when plain, single-quoted otherwise. */
const shellQuote = (value: string) => (/^[\w./-]+$/.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`);

/** What an agent's token may do: the members it works as, one per workspace it covers. */
export interface McpAccess {
  clientId: string;
  clientName: string;
  members: ReadonlyArray<Effect.Success<ReturnType<typeof agentMembers>>[number]>;
}

/** The optional `workspace` argument every workspace tool takes. */
const workspaceArg = Schema.optional(
  Schema.String.annotate({
    description: "The workspace to work in: its slug or name, from list_workspaces. Needed only when you can work in more than one.",
  }),
);

/** A tool's input: its own fields and the workspace to work in. */
const inWorkspace = <F extends Schema.Struct.Fields>(fields: F) => input(Schema.Struct({ ...fields, workspace: workspaceArg }));

/**
 * The member an agent works as in the workspace it names (slug or name, any case), or in its only
 * workspace when it names none. A string says what went wrong, for the agent to correct.
 */
const pickMember = (access: McpAccess, workspace: string | undefined) => {
  const list = access.members.map((m) => `${m.workspaceName} (${m.workspaceSlug})`).join(", ");
  if (workspace === undefined || workspace.trim() === "") {
    if (access.members.length === 1) return access.members[0]!;
    return `You can work in several workspaces: ${list}. Pass the one the person asked for as "workspace"; if they did not say, ask them.`;
  }
  const wanted = workspace.trim().toLowerCase();
  return (
    access.members.find((m) => m.workspaceSlug.toLowerCase() === wanted) ??
    access.members.find((m) => m.workspaceName.toLowerCase() === wanted) ??
    `You cannot work in "${workspace}". You can work in: ${list}.`
  );
};

const describeView = (view: DocumentView) => {
  const d = view.document;
  const header = [
    `# ${d.title}`,
    `slug: ${d.slug} · status: ${d.status} · revision ${view.revision.number} (${view.revision.state})` +
      (view.approvedRevisionNumber ? ` · approved revision: ${view.approvedRevisionNumber}` : " · never approved"),
    d.path.length ? `path: ${d.path.join(" / ")}` : null,
    d.summary ? `summary: ${d.summary}` : null,
    d.openThreads ? `open comments: ${d.openThreads} (read them with list_comments)` : null,
    view.reviews.length ? `reviews: ${view.reviews.map((r) => `${r.reviewer.name} ${r.decision}`).join("; ")}` : null,
    view.revisions[0]?.state === "changes_requested"
      ? `changes requested on revision ${view.revisions[0].number}: what to change is in the open comment threads. Call list_comments, address every open thread in a new revision (submit_revision), then reply_to_comment on each one.`
      : null,
  ].filter(Boolean);
  const body = view.sections.map((s) => `## [${s.part}] ${s.title}\n\n${s.markdown}`).join("\n\n");
  return `${header.join("\n")}\n\n${body}`;
};

const describeThreads = (slug: string, threads: ReadonlyArray<CommentThread>, open: boolean) => {
  if (threads.length === 0) return open ? `No open comments on "${slug}".` : `No comments on "${slug}".`;
  const blocks = threads.map((t) => {
    const where =
      t.part === null
        ? `part: null (general, on the whole document)`
        : `[${t.part}] ${t.sectionTitle ?? `${t.section} (section no longer in the latest revision)`}`;
    const state = t.resolved ? `resolved by ${t.resolved.by.name}` : "open";
    const anchor =
      t.part === null
        ? t.review
          ? `Changes requested by ${t.review.reviewer.name}: their overall note on revision ${t.revisionNumber}`
          : "On the whole document"
        : t.quote
          ? `On: "${t.quote.text}"${t.outdated ? " (outdated: this text is no longer in the latest revision)" : ""}`
          : `On the whole section${t.outdated ? " (outdated)" : ""}`;
    const comments = t.comments.map((c, i) => {
      const who = `${c.author.name}${c.viaAgent ? ` via ${c.clientName ?? "agent"}` : ""}`;
      return `${i === 0 ? "-" : "  - reply:"} ${who}: ${c.deleted ? "(deleted)" : mentionsAsText(c.body, c.mentions)}`;
    });
    return [`### Thread ${t.id} · ${state} · ${where} · written on revision ${t.revisionNumber}`, anchor, ...comments].join("\n");
  });
  return `${threads.length} ${open ? "open " : ""}comment thread${threads.length === 1 ? "" : "s"} on "${slug}", checked against the latest revision:\n\n${blocks.join("\n\n")}`;
};

/**
 * The MCP endpoint. Built once over the server's shared database; tools act for the member the
 * OAuth token belongs to, always marked as "via agent".
 */
export const makeMcpHandler = (db: Database, links: UploadLinks) =>
  createMcpHandler(
  (context) => {
    const access = context.authInfo?.extra?.access as McpAccess | undefined;
    const server = new McpServer({ name: "specline", version: "0.1.0" }, { instructions: AGENT_INSTRUCTIONS });

    /**
     * Runs a core effect as the agent's member in the workspace it names, and notes the agent's use
     * there for Settings (throttled in core). Failures become readable tool errors.
     */
    const run = async <A, E>(workspace: string | undefined, effect: (actor: Actor) => Effect.Effect<A, E, Db>, render: (value: A) => ReturnType<typeof text>) => {
      if (!access) return { ...text("Not signed in."), isError: true };
      const member = pickMember(access, workspace);
      if (typeof member === "string") return { ...text(member), isError: true };
      const { workspaceId, memberId, name, role } = member;
      const actor: Actor = { workspaceId, memberId, name, role, viaAgent: true, clientName: access.clientName };
      const used = Effect.andThen(recordAgentUse(actor, access.clientId), effect(actor));
      const exit = await Effect.runPromiseExit(Effect.provideService(used, Db, db));
      if (Exit.isSuccess(exit)) return render(exit.value);
      const failure = exit.cause.reasons.find(Cause.isFailReason);
      const message = failure ? String((failure.error as { message?: string }).message ?? failure.error) : Cause.pretty(exit.cause);
      return { ...text(message), isError: true };
    };

    server.registerTool(
      "get_guide",
      {
        description: "How to work in specline: the workflow, the spec file format, how to write the Design, Implementation and Instructions parts, and an example. Read it once before writing.",
        annotations: { readOnlyHint: true },
      },
      async () => text(AGENT_GUIDE),
    );

    server.registerTool(
      "list_workspaces",
      {
        description:
          "The workspaces you can work in for the person you work for. Every other tool takes one as \"workspace\" (its slug or name); you can leave it out when there is only one. Work in the workspace the person asked for; if they did not say and there are several, ask them.",
        annotations: { readOnlyHint: true },
      },
      async () =>
        access
          ? text(access.members.map((m) => `- ${m.workspaceName} (slug: ${m.workspaceSlug}), you work as ${m.name} (${m.role})`).join("\n"))
          : { ...text("Not signed in."), isError: true },
    );

    server.registerTool(
      "upload_asset",
      {
        description:
          "Get a one-time link to upload a screenshot or photo (PNG, JPEG, WebP or GIF, up to 5 MB) to embed in a spec. Returns a curl command that sends the file from disk; it prints the Markdown to paste into the spec. Do not upload diagrams: write them as a mermaid code block.",
        inputSchema: inWorkspace({
          filename: Schema.String.annotate({ description: "The file's name, for example team-desktop.png" }),
          alt: Schema.optional(Schema.String.annotate({ description: "What the image shows, for people who cannot see it" })),
        }),
      },
      async (args) =>
        run(
          args.workspace,
          (actor) =>
            Effect.map(fileType(args.filename), () =>
              signUploadToken(links.secret, {
                f: crypto.randomUUID(),
                w: actor.workspaceId,
                m: actor.memberId,
                n: args.filename,
                a: args.alt ?? args.filename,
                e: Math.floor(Date.now() / 1000) + UPLOAD_LINK_SECONDS,
              }),
            ),
          (token) => {
            const link = `${links.baseURL}/uploads/${token}`;
            return text(
              [
                `Send the file with this command, from the folder it is in:`,
                ``,
                `curl -sS --fail-with-body -T ${shellQuote(args.filename)} "${link}"`,
                ``,
                `It prints the Markdown to paste into the spec. The link expires in ${UPLOAD_LINK_SECONDS / 60} minutes and takes one file; the image itself is kept. For another file, call upload_asset again.`,
              ].join("\n"),
            );
          },
        ),
    );

    server.registerTool(
      "list_members",
      {
        description: "People in the workspace, with the email to use when asking them to review, and the token that mentions them in a comment.",
        inputSchema: inWorkspace({}),
        annotations: { readOnlyHint: true },
      },
      async (args) => run(args.workspace, (actor) => listMembers(actor), (members) => text(members.map((m) => `- ${m.name} <${m.email}> (${m.role}), mention as ${mentionToken(m.id)}`).join("\n"))),
    );

    server.registerPrompt(
      "write_spec",
      {
        title: "Write a spec in specline",
        description: "Turn an idea into a spec draft, following the specline guide, and ask for review.",
        argsSchema: input(Schema.Struct({ idea: Schema.String.annotate({ description: "What the spec is about" }) })),
      },
      async (args) => ({
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text: `Write a specline spec for: ${args.idea}\n\nFirst call get_guide and follow it: search for existing specs, pick a parent, write the Design and Implementation parts for people to review and the Instructions for builders, create the draft, then request review. Ask me before you invent a decision; put anything unknown as an Open row in the Questions tab.`,
            },
          },
        ],
      }),
    );

    server.registerTool(
      "search_documents",
      {
        description: "Full-text search over specs and research. Returns the best-matching section of each document.",
        inputSchema: inWorkspace({
          query: Schema.String,
          type: Schema.optional(Schema.Literals(["spec", "research"])),
          status: Schema.optional(Schema.Literals(["writing", "draft", "in_progress", "in_review", "approved", "rejected"])),
        }),
        annotations: { readOnlyHint: true },
      },
      async (args) =>
        run(args.workspace, (actor) => searchDocuments(actor, args.query, { type: args.type, status: args.status }), (hits) =>
          json(hits.map((h) => ({ slug: h.document.slug, title: h.document.title, status: h.document.status, section: h.section.title, part: h.section.part, snippet: h.snippet }))),
        ),
    );

    server.registerTool(
      "get_document",
      {
        description:
          "Read a document. By default the latest approved revision (or the latest when none is approved). Ask for part 'design', 'implementation' or 'instructions' to get only that part, e.g. 'instructions' for the build detail, or one section by its key.",
        inputSchema: inWorkspace({
          document: Schema.String.annotate({ description: "Slug or id" }),
          revision: Schema.optional(Schema.Union([Schema.Literals(["approved", "latest"]), Schema.Number])),
          part: Schema.optional(Schema.Literals(["design", "implementation", "instructions"])),
          section: Schema.optional(Schema.String),
        }),
        annotations: { readOnlyHint: true },
      },
      async (args) =>
        run(args.workspace, (actor) => getDocument(actor, args.document, { revision: args.revision, part: args.part, section: args.section }), (view) => text(describeView(view))),
    );

    server.registerTool(
      "get_tree",
      {
        description: "The document tree, parents before children. Optionally only the subtree under one document.",
        inputSchema: inWorkspace({ root: Schema.optional(Schema.String) }),
        annotations: { readOnlyHint: true },
      },
      async (args) =>
        run(args.workspace, (actor) => getTree(actor, args.root), (nodes) =>
          text(nodes.map((n) => `${"  ".repeat(n.depth)}- ${n.title} (${n.slug}, ${n.type}, ${n.status})`).join("\n") || "No documents yet."),
        ),
    );

    server.registerTool(
      "create_document",
      {
        description: `Create a new document in Draft from a Markdown spec file. Search first so you do not duplicate an existing spec; see get_guide.\n\n${SPEC_FORMAT}`,
        inputSchema: inWorkspace({ markdown: Schema.String }),
      },
      async (args) =>
        run(args.workspace, (actor) => createDocument(actor, args.markdown), (created) => text(withDiagramNotes(`Created "${created.slug}" (revision 1, draft).`, args.markdown))),
    );

    server.registerTool(
      "submit_revision",
      {
        description:
          "Save a new revision of a document from the full Markdown file. Once a document is approved, a new revision is a proposal: the approved one stays live until the proposal passes review. Read open comments with list_comments first and address every one; afterwards reply_to_comment on each, saying what changed or why not.",
        inputSchema: inWorkspace({ document: Schema.String, markdown: Schema.String }),
      },
      async (args) =>
        run(args.workspace, (actor) => submitRevision(actor, args.document, args.markdown), (saved) =>
          text(withDiagramNotes(`Saved revision ${saved.revision} of "${saved.slug}" (${saved.state}).`, args.markdown)),
        ),
    );

    server.registerTool(
      "start_writing",
      {
        description:
          "Start writing a spec tab by tab, so people watch it take shape. Without `document` it creates a new spec in status Writing; with one it rewrites that spec while its live revision stays as it is. Then set_outline, write_section for each tab, and finish_writing. For a small edit use submit_revision instead.",
        inputSchema: inWorkspace({
          title: Schema.String,
          summary: Schema.optional(Schema.String.annotate({ description: "One line, shown under the title" })),
          type: Schema.optional(Schema.Literals(["spec", "research"])),
          parent: Schema.optional(Schema.String.annotate({ description: "Slug of the document it belongs under" })),
          document: Schema.optional(Schema.String.annotate({ description: "Slug or id of a spec to rewrite" })),
        }),
      },
      async (args) =>
        run(args.workspace, (actor) => startWriting(actor, args), (started) =>
          text(
            `${started.resumed ? "Still writing" : "Writing"} ${started.slug}. Set the outline with set_outline, send each tab with write_section, then finish_writing.`,
          ),
        ),
    );

    server.registerTool(
      "set_outline",
      {
        description:
          "Set or change the tabs you plan to write, each with a one-line intent (what the tab will say, at most 200 characters). Use the tab names from get_guide; Instructions is one tab titled Instructions. Call it again when the plan changes: written tabs you leave out are marked removed and left out of the spec.",
        inputSchema: inWorkspace({
          document: Schema.String,
          tabs: Schema.Array(Schema.Struct({ part: Part, title: Schema.String, intent: Schema.String })),
        }),
      },
      async (args) =>
        run(args.workspace, (actor) => setOutline(actor, args.document, args.tabs), (result) =>
          text(
            [
              "Outline saved:",
              ...result.outline.map((tab) => `- [${tab.part}] ${tab.title} (${tab.key})${tab.removed ? " · removed" : ""}${tab.intent ? `: ${tab.intent}` : ""}`),
              result.added.length ? `Added: ${result.added.join(", ")}` : null,
              result.moved.length ? `Moved: ${result.moved.join(", ")}` : null,
              result.removed.length ? `Removed: ${result.removed.join(", ")}` : null,
            ]
              .filter(Boolean)
              .join("\n"),
          ),
        ),
    );

    server.registerTool(
      "write_section",
      {
        description:
          "Send one tab's full Markdown, without its # heading (use ## inside it). Sending a tab again replaces it; people see what changed. Go back to an earlier tab whenever a later one changes it.",
        inputSchema: inWorkspace({ document: Schema.String, part: Part, title: Schema.String, markdown: Schema.String }),
      },
      async (args) =>
        run(args.workspace, (actor) => writeSection(actor, args.document, args), (saved) => {
          if (saved.unchanged) return text(`Unchanged: ${saved.title} is the same as pass ${saved.number}.`);
          const { added, changed, removed } = saved.summary;
          const line = `Saved ${saved.title}, pass ${saved.number}: +${added} ~${changed} −${removed}.`;
          return text(saved.notes.length ? `${line}\n\nTo fix in this tab:\n${saved.notes.map((n) => `- ${n}`).join("\n")}` : line);
        }),
    );

    server.registerTool(
      "finish_writing",
      {
        description:
          "Save what you wrote as a revision: the latest text of every tab in the outline, in outline order. Tabs not written yet are left out. A new spec becomes a Draft. Then ask for review with request_review.",
        inputSchema: inWorkspace({ document: Schema.String }),
      },
      async (args) =>
        run(args.workspace, (actor) => finishWriting(actor, args.document), (done) =>
          text(
            `Saved revision ${done.revision} of "${done.slug}" (${done.state}); the spec is ${done.status.replace("_", " ")}.` +
              (done.skipped.length ? ` Left out, not written: ${done.skipped.join(", ")}.` : ""),
          ),
        ),
    );

    server.registerTool(
      "request_review",
      {
        description:
          "Ask people to review the latest revision. Without reviewers it goes to the document's reviewers, or to the person you work for when it has none; people you name become its reviewers. Every reviewer has to approve. Reviewers approve the Design and Implementation parts only. Agents can request review but never approve. Only works on documents the person you work for owns, or when they are an admin. A rejected document has to be reopened by a person first.",
        inputSchema: inWorkspace({
          document: Schema.String,
          reviewers: Schema.optional(Schema.Array(Schema.String).annotate({ description: "Member emails (see list_members). Leave out to ask the person you work for." })),
        }),
      },
      async (args) =>
        run(args.workspace, (actor) => requestReview(actor, args.document, args.reviewers ?? []), (done) => text(`In review with ${done.reviewers.join(", ")}.`)),
    );

    server.registerTool(
      "list_comments",
      {
        description:
          "Comment threads people left on a document, each anchored to a section and often to quoted text, with replies. General threads (part: null) are about the whole document: a reviewer's overall note when requesting changes, or the reason a spec was rejected. Open threads only unless you ask for all. 'outdated' means the quoted text or the section is no longer in the latest revision. Read these before revising a document, and address every open one.",
        inputSchema: inWorkspace({
          document: Schema.String.annotate({ description: "Slug or id" }),
          status: Schema.optional(Schema.Literals(["open", "all"]).annotate({ description: "'open' (default) or 'all', including resolved threads" })),
        }),
        annotations: { readOnlyHint: true },
      },
      async (args) => {
        const status = args.status ?? "open";
        return run(args.workspace, (actor) => listThreads(actor, args.document, { revision: "latest", status }), (threads) => text(describeThreads(args.document, threads, status === "open")));
      },
    );

    server.registerTool(
      "add_comment",
      {
        description:
          "Start a comment thread on a section of the latest revision, for example to ask reviewers a question about a passage. Give the part and the section's key (get_document lists them as '## [part] Title'; the key is the title in lower case with dashes, e.g. 'behaviour'). Optionally quote the exact words the comment is about; the quote must occur in that section. To make sure someone sees it, mention them: write their token from list_members, like <@id>, in the text. They are notified, the person you work for included.",
        inputSchema: inWorkspace({
          document: Schema.String.annotate({ description: "Slug or id" }),
          part: Schema.Literals(["design", "implementation", "instructions"]),
          section: Schema.String.annotate({ description: "The section's key, e.g. 'behaviour'. The instructions part has one section, 'instructions'." }),
          quote: Schema.optional(Schema.String.annotate({ description: "Exact words from the section. Leave out to comment on the whole section." })),
          body: Schema.String.annotate({ description: "The comment, in Markdown" }),
        }),
      },
      async (args) =>
        run(
          args.workspace,
          (actor) =>
            startThread(actor, args.document, {
              part: args.part,
              section: args.section,
              quote: args.quote === undefined ? undefined : { text: args.quote, prefix: "", suffix: "" },
              body: args.body,
            }),
          (thread) => text(`Started thread ${thread.id} on [${thread.part}] ${thread.sectionTitle}.`),
        ),
    );

    server.registerTool(
      "reply_to_comment",
      {
        description:
          "Reply to a comment thread, general ones included, for example to say how you addressed it in a new revision. You cannot resolve threads; the person who started it, the document owner or an admin does. To make sure someone sees it, mention them: write their token from list_members, like <@id>, in the text. They are notified, the person you work for included.",
        inputSchema: inWorkspace({
          thread: Schema.String.annotate({ description: "The thread id from list_comments" }),
          body: Schema.String.annotate({ description: "The reply, in Markdown" }),
        }),
      },
      async (args) => run(args.workspace, (actor) => reply(actor, args.thread, args.body), () => text("Replied.")),
    );

    server.registerTool(
      "report_progress",
      {
        description: `Say in a few words what you are working on in a document (for example 'Reading the transfer code'). Shown on the dashboard for ten minutes, and while you write a spec with start_writing, live on its page. Steps: ${STEP_HELP}.`,
        inputSchema: inWorkspace({
          document: Schema.String,
          text: Schema.String,
          step: Schema.optional(Schema.Literals(["researching", "outlining", "writing", "revising", "checking", "waiting"])),
          section: Schema.optional(Schema.String.annotate({ description: "The tab you are on, by title" })),
        }),
      },
      async (args) => run(args.workspace, (actor) => reportProgress(actor, args.document, args.text, args.step, args.section), () => text("Noted.")),
    );

    return server;
  },
  // Answer with plain JSON once the tool has finished: every tool replies in one message, so a stream
  // would add nothing. Streaming is possible if a tool ever reports progress.
  { responseMode: "json" },
);
