import { createMcpHandler, McpServer, type StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { type Actor, type DocumentView, AGENT_GUIDE, AGENT_INSTRUCTIONS, SPEC_FORMAT, lintDiagrams } from "@specline/contract";
import {
  createDocument,
  getDocument,
  getTree,
  listMembers,
  reportProgress,
  saveFile,
  requestReview,
  searchDocuments,
  submitRevision,
} from "@specline/core";
import { type Database, Db } from "@specline/core/db";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";

/** Effect Schema in, Standard Schema with JSON Schema out: what the MCP SDK takes for tool inputs. */
const input = <S extends Schema.Top>(schema: S): StandardSchemaWithJSON<S["Encoded"], S["Type"]> =>
  Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(schema as never)) as never;

const text = (value: string) => ({ content: [{ type: "text" as const, text: value }] });

/** Appends diagram naming problems to a save confirmation, so the agent fixes them in its next revision. */
const withDiagramNotes = (saved: string, markdown: string) => {
  const notes = lintDiagrams(markdown);
  return notes.length
    ? `${saved}\n\nDiagram names to fix (they make diagrams hard to read; submit a revision with shorter names):\n${notes.map((n) => `- ${n}`).join("\n")}`
    : saved;
};
const json = (value: unknown) => text(JSON.stringify(value, null, 2));

const describeView = (view: DocumentView) => {
  const d = view.document;
  const header = [
    `# ${d.title}`,
    `slug: ${d.slug} · status: ${d.status} · revision ${view.revision.number} (${view.revision.state})` +
      (view.approvedRevisionNumber ? ` · approved revision: ${view.approvedRevisionNumber}` : " · never approved"),
    d.path.length ? `path: ${d.path.join(" / ")}` : null,
    d.summary ? `summary: ${d.summary}` : null,
    view.reviews.length
      ? `reviews: ${view.reviews.map((r) => `${r.reviewer.name} ${r.decision}${r.reason ? ` ("${r.reason}")` : ""}`).join("; ")}`
      : null,
  ].filter(Boolean);
  const body = view.sections.map((s) => `## [${s.part}] ${s.title}\n\n${s.markdown}`).join("\n\n");
  return `${header.join("\n")}\n\n${body}`;
};

/**
 * The MCP endpoint. Built per request: tools run against that request's database connection and act
 * for the member the OAuth token belongs to, always marked as "via agent".
 */
export const makeMcpHandler = (db: Database) =>
  createMcpHandler(
  (context) => {
    const actor = context.authInfo?.extra?.actor as Actor | undefined;
    const server = new McpServer({ name: "specline", version: "0.1.0" }, { instructions: AGENT_INSTRUCTIONS });

    /** Runs a core effect as the agent's member; failures become readable tool errors. */
    const run = async <A, E>(effect: Effect.Effect<A, E, Db>, render: (value: A) => ReturnType<typeof text>) => {
      if (!actor) return { ...text("Not signed in."), isError: true };
      const exit = await Effect.runPromiseExit(Effect.provideService(effect, Db, db));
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
      "upload_asset",
      {
        description:
          "Upload a screenshot or photo (PNG, JPEG, WebP or GIF, up to 5 MB) to embed in a spec. Returns the Markdown to paste into the spec. Do not upload diagrams: write them as a mermaid code block.",
        inputSchema: input(
          Schema.Struct({
            filename: Schema.String.annotate({ description: "For example team-desktop.png" }),
            data_base64: Schema.String.annotate({ description: "The file's bytes, base64 encoded" }),
            alt: Schema.optional(Schema.String.annotate({ description: "What the image shows, for people who cannot see it" })),
          }),
        ),
      },
      async (args) => {
        const bytes = Uint8Array.from(atob(args.data_base64.replace(/\s/g, "")), (c) => c.charCodeAt(0));
        return run(saveFile(actor!, { filename: args.filename, bytes }), (file) =>
          text(`Uploaded. Embed it with:\n\n![${args.alt ?? args.filename}](${file.url} "Caption shown under the image")`),
        );
      },
    );

    server.registerTool(
      "list_members",
      {
        description: "People in this workspace, with the email to use when asking them to review.",
        annotations: { readOnlyHint: true },
      },
      async () => run(listMembers, (members) => text(members.map((m) => `- ${m.name} <${m.email}> (${m.role})`).join("\n"))),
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
        inputSchema: input(
          Schema.Struct({
            query: Schema.String,
            type: Schema.optional(Schema.Literals(["spec", "research"])),
            status: Schema.optional(Schema.Literals(["draft", "in_progress", "in_review", "approved", "rejected"])),
          }),
        ),
        annotations: { readOnlyHint: true },
      },
      async (args) =>
        run(searchDocuments(args.query, { type: args.type, status: args.status }), (hits) =>
          json(hits.map((h) => ({ slug: h.document.slug, title: h.document.title, status: h.document.status, section: h.section.title, part: h.section.part, snippet: h.snippet }))),
        ),
    );

    server.registerTool(
      "get_document",
      {
        description:
          "Read a document. By default the latest approved revision (or the latest when none is approved). Ask for part 'design', 'implementation' or 'instructions' to get only that part, e.g. 'instructions' for the build detail, or one section by its key.",
        inputSchema: input(
          Schema.Struct({
            document: Schema.String.annotate({ description: "Slug or id" }),
            revision: Schema.optional(Schema.Union([Schema.Literals(["approved", "latest"]), Schema.Number])),
            part: Schema.optional(Schema.Literals(["design", "implementation", "instructions"])),
            section: Schema.optional(Schema.String),
          }),
        ),
        annotations: { readOnlyHint: true },
      },
      async (args) =>
        run(getDocument(args.document, { revision: args.revision, part: args.part, section: args.section }), (view) => text(describeView(view))),
    );

    server.registerTool(
      "get_tree",
      {
        description: "The document tree, parents before children. Optionally only the subtree under one document.",
        inputSchema: input(Schema.Struct({ root: Schema.optional(Schema.String) })),
        annotations: { readOnlyHint: true },
      },
      async (args) =>
        run(getTree(args.root), (nodes) =>
          text(nodes.map((n) => `${"  ".repeat(n.depth)}- ${n.title} (${n.slug}, ${n.type}, ${n.status})`).join("\n") || "No documents yet."),
        ),
    );

    server.registerTool(
      "create_document",
      {
        description: `Create a new document in Draft from a Markdown spec file. Search first so you do not duplicate an existing spec; see get_guide.\n\n${SPEC_FORMAT}`,
        inputSchema: input(Schema.Struct({ markdown: Schema.String })),
      },
      async (args) =>
        run(createDocument(actor!, args.markdown), (created) => text(withDiagramNotes(`Created "${created.slug}" (revision 1, draft).`, args.markdown))),
    );

    server.registerTool(
      "submit_revision",
      {
        description:
          "Save a new revision of a document from the full Markdown file. Once a document is approved, a new revision is a proposal: the approved one stays live until the proposal passes review.",
        inputSchema: input(Schema.Struct({ document: Schema.String, markdown: Schema.String })),
      },
      async (args) =>
        run(submitRevision(actor!, args.document, args.markdown), (saved) =>
          text(withDiagramNotes(`Saved revision ${saved.revision} of "${saved.slug}" (${saved.state}).`, args.markdown)),
        ),
    );

    server.registerTool(
      "request_review",
      {
        description:
          "Ask people to review the latest revision. Without reviewers it goes to the person you work for. Reviewers approve the Design and Implementation parts only. Agents can request review but never approve.",
        inputSchema: input(
          Schema.Struct({
            document: Schema.String,
            reviewers: Schema.optional(Schema.Array(Schema.String).annotate({ description: "Member emails (see list_members). Leave out to ask the person you work for." })),
          }),
        ),
      },
      async (args) =>
        run(requestReview(actor!, args.document, args.reviewers ?? []), (done) => text(`In review with ${done.reviewers.join(", ")}.`)),
    );

    server.registerTool(
      "report_progress",
      {
        description: "Say in a few words what you are working on in a document (for example 'Writing Behaviour'). Shown on the dashboard for ten minutes.",
        inputSchema: input(Schema.Struct({ document: Schema.String, text: Schema.String })),
      },
      async (args) => run(reportProgress(actor!, args.document, args.text), () => text("Noted.")),
    );

    return server;
  },
  // Answer with plain JSON once the tool has finished, not a stream: the request's database
  // connection closes as soon as the response is returned.
  { responseMode: "json" },
);
