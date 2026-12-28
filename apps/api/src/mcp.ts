import { GraphHealth } from "@specline/contract";
import { graphHealth } from "@specline/core";
import { ConfigureDiscovery, ReviewDiscovery, ApplyDiscovery, TraceImpact, ResolveDiscovery, StartDiscovery, DiscoveryState, SubmitChanges, SaveDiscoveryProposal, GetDiscoveryProposal, DiscardDiscoveryProposals, FinishDiscovery } from "@specline/contract";
import { configureDiscovery, reviewDiscovery, applyDiscovery, traceImpact, startDiscovery, getDiscoveryState, submitChanges, resolveDiscovery, saveDiscoveryProposal, getDiscoveryProposal, discardDiscoveryProposals, finishDiscovery } from "@specline/core";
import { KnowledgeWrite } from "@specline/contract";
import { semanticScores } from "./context-model.ts";
import { searchContext, readContext, getKnowledge, listKnowledge, writeKnowledge } from "@specline/core";
import { createMcpHandler, McpServer, type StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { type Actor, type CommentThread, type DocumentView, AGENT_GUIDE, AGENT_INSTRUCTIONS,  mentionsAsText, mentionToken } from "@specline/contract";
import {
  type agentMembers,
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
} from "@specline/core";
import { type Database, Db } from "@specline/core/db";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";
import { signUploadToken, UPLOAD_LINK_SECONDS } from "./upload-token.ts";

/** Effect Schema in, Standard Schema with JSON Schema out: what the MCP SDK takes for tool inputs. */
const input = <S extends Schema.Top>(schema: S, strict = false): StandardSchemaWithJSON<S["Encoded"], S["Type"]> =>
  Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(schema as never, strict ? { parseOptions: { onExcessProperty: "error" } } : {})) as never;

const text = (value: string) => ({ content: [{ type: "text" as const, text: value }] });

const json = (value: unknown) => text(JSON.stringify(value, null, 2));

const Part = Schema.Literals(["design", "implementation"]);
const STEP_HELP =
  "researching (reading code or docs), outlining, writing (a section for the first time), revising (an earlier section), checking (re-reading the whole spec), waiting (for the person you work for)";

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
const previewInput = <F extends Schema.Struct.Fields>(fields: F) => input(Schema.Struct({ ...fields, workspace: workspaceArg }), true);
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
      ? `changes requested on revision ${view.revisions[0].number}: what to change is in the open comment threads. Call list_comments, address every open thread in a new revision (start_writing with this document), then reply_to_comment on each one.`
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

    server.registerTool("configure_discovery", {
      description: "Admin opt-in only on explicit request. Set integration branch and require Discovery Apply for ALL agent Knowledge writes in this workspace. Use current expectedGeneration from get_discovery_state policies or 0 initially. Changing branch resets checkpoint.",
      inputSchema: previewInput(ConfigureDiscovery.fields),
    }, async ({ workspace, ...input }) => run(workspace, actor => configureDiscovery(actor, input), json));

    server.registerTool("review_discovery", {
      description: "Validate selected proposalIds, followupTaskIds and optional maintenance for a completed publish run. Recheck integration SHA locally first. Returns reviewHash for this exact selection. Inspect diffs via get_discovery_proposal.",
      inputSchema: previewInput(ReviewDiscovery.fields), annotations: { readOnlyHint: true },
    }, async ({ workspace, ...input }) => run(workspace, actor => reviewDiscovery(actor, input), json));

    server.registerTool("apply_discovery", {
      description: "Publish selected Knowledge only on explicit update intent. Supply the reviewed selection, current integration SHA, reviewHash and unique requestId. Retries must repeat identical input. A conflict rolls back the selection.",
      inputSchema: previewInput(ApplyDiscovery.fields),
    }, async ({ workspace, ...input }) => run(workspace, actor => applyDiscovery(actor, input), json));

    server.registerTool("start_discovery", {
      description: "Start a preview (default) or purpose publish on the configured integration commit with repo (exact source identity), branch, scope, comparison, target and requestId. For diff supply base. To resume a paused run send resumeRunId, original target and a new requestId. Never publishes.",
      inputSchema: previewInput(StartDiscovery.fields),
    }, async ({ workspace, ...input }) => run(workspace, actor => startDiscovery(actor, input), json));

    server.registerTool("get_discovery_state", {
      description: "List previews or read a runId. Use repo to see unresolved followups and policies. Choose summary, sources, batches, tasks, report or entry (pass entryId). Follow nextCursor. Report separates product changes, existing knowledge gaps, needs attention and maintenance. Tasks are candidates.",
      inputSchema: previewInput(DiscoveryState.fields), annotations: { readOnlyHint: true },
    }, async ({ workspace, ...input }) => run(workspace, actor => getDiscoveryState(actor, input), json));

    server.registerTool("submit_changes", {
      description: "Send up to 100 path changes, ordered batches from zero. For citations include issued groupId. Seal with batches, count and SHA-256 hash of canonical JSON items. After missing batches resend seal with a new batchId. No code or patches.",
      inputSchema: previewInput(SubmitChanges.fields),
    }, async ({ workspace, ...input }) => run(workspace, actor => submitChanges(actor, input), json));

    server.registerTool("resolve_discovery", {
      description: "Assess up to 20 tasks. Send taskId or a new workflowKey, relative evidence paths and a reason. Use documentKey (slug) for changes. Use origin new, existing or unknown for proposed changes, required for missing. Uncertainty requires a keyed question.",
      inputSchema: previewInput(ResolveDiscovery.fields),
    }, async ({ workspace, ...input }) => run(workspace, actor => resolveDiscovery(actor, input), json));

    server.registerTool("save_discovery_proposal", {
      description: "Save one complete preview document. Keep existing block IDs and order. Explain every changed or new block with a zero-based blockIndex and taskId. Never publishes.",
      inputSchema: previewInput(SaveDiscoveryProposal.fields),
    }, async ({ workspace, ...input }) => run(workspace, actor => saveDiscoveryProposal(actor, input), json));

    server.registerTool("get_discovery_proposal", {
      description: "Read the pinned original, proposal, changed blocks and drift.",
      inputSchema: previewInput(GetDiscoveryProposal.fields), annotations: { readOnlyHint: true },
    }, async ({ workspace, ...input }) => run(workspace, actor => getDiscoveryProposal(actor, input), json));

    server.registerTool("discard_discovery_proposals", {
      description: "Discard selected drafts in this run. Preserves history.",
      inputSchema: previewInput(DiscardDiscoveryProposals.fields),
    }, async ({ workspace, ...input }) => run(workspace, actor => discardDiscoveryProposals(actor, input), json));

    server.registerTool("finish_discovery", {
      description: "Pause, cancel or finish a preview. Declare inventoryComplete, known gaps and local fingerprint. Read report via get_discovery_state. Never publishes.",
      inputSchema: previewInput(FinishDiscovery.fields),
    }, async ({ workspace, ...input }) => run(workspace, actor => finishDiscovery(actor, input), json));

    server.registerTool("graph_health", {
      description: "Review Knowledge graph evidence and prioritized warnings. Weak text overlap suggests inspection only. Never delete links automatically.",
      inputSchema: previewInput(GraphHealth.fields), annotations: { readOnlyHint: true },
    }, async ({ workspace, ...input }) => run(workspace, actor => graphHealth(actor, input), json));

    server.registerTool("trace_impact", {
      description: "Trace typed Knowledge dependencies from confirmed read_context entryIds. Default depth 1, max 2, up to 30 affected entries. Pass searchEntryIds in search_context order (up to 10) for a five-document shortlist and displaced IDs. root marks the starting document, supported indicates a direct graph path. Verify evidence via read_context. Missing links do not rule out impact.",
      inputSchema: previewInput(TraceImpact.fields), annotations: { readOnlyHint: true },
    }, async ({ workspace, ...input }) => run(workspace, actor => traceImpact(actor, input), json));

    server.registerTool("search_context", {
      description: "Search current product Knowledge. Ask one focused question in the language of the entries. Returns five distinct entry previews with topics and best matching block. Use read_context for evidence. Semantic results can be unrelated. Use fulltext for keywords, or an exact slug or KN-001. Search specs separately with search_documents.",
      inputSchema: inWorkspace({
        query: Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(500)),
        limit: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10 }))),
        mode: Schema.optional(Schema.Literals(["auto", "fulltext"])), includeRemoved: Schema.optional(Schema.Boolean),
      }), annotations: { readOnlyHint: true },
    }, async ({ workspace, query, limit, mode, includeRemoved }) => run(workspace,
      actor => searchContext(actor, query, limit ?? 5, mode === "fulltext" ? undefined : semanticScores, includeRemoved), json));

    server.registerTool("read_context", {
      description: "Read a search_context result by slug and revision. Omit blockId for the entry including sibling topics, or pass blockId for one exact block. Follow nextOffset with offset for more blocks. Includes evidence, sources and verification.",
      inputSchema: inWorkspace({
        slug: KnowledgeWrite.fields.slug, revision: Schema.Int.check(Schema.isGreaterThan(0)),
        blockId: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200))),
        offset: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
      }), annotations: { readOnlyHint: true },
    }, async ({ workspace, slug, revision, blockId, offset }) => run(workspace,
      actor => readContext(actor, slug, revision, blockId, offset), json));

    server.registerTool("list_knowledge", {
      description: "Read the workspace tree before every Discovery run. Pass includeRemoved to check earlier owners before creating new entries. Map product modules and independent workflows before writing. Check coverage against code and tests even when an overview exists. Join parentSlug to slug (null is a root). Compare titles, topics (block headings), kinds and relatedSlugs across branches. Read candidate entries with get_knowledge and reuse their slugs.",
      inputSchema: inWorkspace({ includeRemoved: Schema.optional(Schema.Boolean) }), annotations: { readOnlyHint: true },
    }, async ({ workspace, includeRemoved }) => run(workspace, listKnowledge,
      items => json(includeRemoved ? items : items.filter(item => item.lifecycle !== "removed"))));

    server.registerTool("get_knowledge", {
      description: "Read current placement, relatedSlugs, stable block IDs and evidence before updating a matching topic.",
      inputSchema: inWorkspace({ slug: Schema.String }), annotations: { readOnlyHint: true },
    }, async ({ workspace, slug }) => run(workspace, actor => getKnowledge(actor, slug), ({ revisions, ...entry }) => json({ ...entry, content: revisions[0]!.content })));

    server.registerTool("write_knowledge", {
      description: "Save a FULL replacement snapshot after inspecting the local code and tests. First list_knowledge and inspect plausible matches with get_knowledge. Reuse an existing entry even if renamed or moved. New roots are readable product overviews (kind module, parentSlug null). Create missing domains, features and capabilities under the closest matching parentSlug with expectedRevision 0. Trace each distinct workflow through decisions, outcomes and failure paths. Include fenced mermaid in flow blocks only when verified branches, handoffs or lifecycle transitions benefit from a diagram. On update pass latest as expectedRevision, omit parentSlug to preserve placement, omit relatedSlugs to preserve links or supply the complete list of related slugs. Reuse existing block IDs; omit id for new blocks. Missing blocks are removed. Omit relationships to preserve them. A complete replacement uses type requires, governed_by or triggers, targetEntryId from get_knowledge, existing supporting blockId and reason. Empty list clears links. Managed workspaces require Discovery Apply. Write concise Markdown per topic. Cite repository, relative path, commit SHA and optional symbol. For each source, add an explanation in the entry language (one plain sentence, up to 280 characters) stating the specific rule, outcome or limitation the file demonstrates for this block. Distinguish what a test checks from what the implementation enforces. Omit unsupported claims, code snippets and generic file descriptions. For GitHub use the verified repository URL (https://github.com/owner/repo) without credentials so the reader can link to the file at the cited commit. Never upload source snippets or secrets. Distinguish inferred and unknown behavior.",
      inputSchema: inWorkspace(KnowledgeWrite.fields),
    }, async ({ workspace, ...entry }) => run(workspace, actor => writeKnowledge(actor, entry), json));

    server.registerTool(
      "get_guide",
      {
        description: "How to work in specline: the workflow, the spec file format, how to write a single page with topic headings, and an example. Read it once before writing.",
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
              text: `Write a specline spec for: ${args.idea}\n\nFirst call get_guide and follow it: search for existing specs, pick a parent, write one page with start_writing, set_outline, write_section and finish_writing. Use one Summary entry and ## topics. Then request review. Ask me before you invent a decision; put anything unknown as an Open row under Open questions.`,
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
          "Read a document. By default the latest approved revision (or the latest when none is approved). Read the entire page by default. For legacy documents you can filter by part or section key.",
        inputSchema: inWorkspace({
          document: Schema.String.annotate({ description: "Slug or id" }),
          revision: Schema.optional(Schema.Union([Schema.Literals(["approved", "latest"]), Schema.Number])),
          part: Schema.optional(Schema.Literals(["design", "implementation"])),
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
      "start_writing",
      {
        description:
          "Start a live document. For a new feature, set_outline with one design/Summary entry, write_section with the full page of ## topics, then finish_writing. With `document`, read list_comments first. Existing sections are retained unless you replace the outline. Keep all relevant content when converting older documents. Reply to open threads after saving.",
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
            `${started.resumed ? "Still writing" : "Writing"} ${started.slug}. Set the outline with set_outline, send each section with write_section, then finish_writing.`,
          ),
        ),
    );

    server.registerTool(
      "set_outline",
      {
        description:
          "Replace the outline. For a feature pass one entry with part design, title Summary and a one-line intent (at most 200 characters). Put all ## topics in its body. Omitted sections are removed, including existing content on a rewrite.",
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
          "Send the complete Markdown for a section without its # heading. For feature specs send all ## topics together in design/Summary. Sending it again replaces its contents and shows the changes.",
        inputSchema: inWorkspace({ document: Schema.String, part: Part, title: Schema.String, markdown: Schema.String }),
      },
      async (args) =>
        run(args.workspace, (actor) => writeSection(actor, args.document, args), (saved) => {
          if (saved.unchanged) return text(`Unchanged: ${saved.title} is the same as pass ${saved.number}.`);
          const { added, changed, removed } = saved.summary;
          const line = `Saved ${saved.title}, pass ${saved.number}: +${added} ~${changed} −${removed}.`;
          return text(saved.notes.length ? `${line}\n\nTo fix in this section:\n${saved.notes.map((n) => `- ${n}`).join("\n")}` : line);
        }),
    );

    server.registerTool(
      "finish_writing",
      {
        description:
          "Save what you wrote as a revision: the latest text of every section in the outline, in outline order. When revising, sections you did not send keep their current text. Sections never written are left out. A new spec becomes a Draft. Once a spec is approved, the new revision is a proposal and the approved one stays live until it passes review. Then ask for review with request_review.",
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
          "Ask people to review the latest revision. Without reviewers it goes to the document's reviewers, or to the person you work for when it has none; people you name become its reviewers. Every reviewer has to approve. Reviewers approve the whole document. Agents can request review but never approve. Only works on documents the person you work for owns, or when they are an admin. A rejected document has to be reopened by a person first.",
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
          "Start a comment thread on a section of the latest revision, for example to ask reviewers a question about a passage. Give the part and the section's key (get_document lists them as '## [part] Title'; the key is the title in lower case with dashes, e.g. 'summary'). Optionally quote the exact words the comment is about; the quote must occur in that section. To make sure someone sees it, mention them: write their token from list_members, like <@id>, in the text. They are notified, the person you work for included.",
        inputSchema: inWorkspace({
          document: Schema.String.annotate({ description: "Slug or id" }),
          part: Schema.Literals(["design", "implementation"]),
          section: Schema.String.annotate({ description: "The section's key, e.g. 'summary'." }),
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
          section: Schema.optional(Schema.String.annotate({ description: "The section you are on, by title" })),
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
