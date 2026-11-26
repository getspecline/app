import { createMcpHandler, McpServer, type StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import type { Actor, DocumentView } from "@specline/contract";
import {
  createDocument,
  getDocument,
  getTree,
  reportProgress,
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
const json = (value: unknown) => text(JSON.stringify(value, null, 2));

export const SPEC_FORMAT = `A spec is one Markdown file:
- YAML frontmatter with at least \`title\`; optional \`summary\`, \`type\` (spec or research), \`parent\` (the parent document's slug).
- Every top-level heading (\`# Overview\`) starts a section. Lower headings stay inside their section.
- Sections above the line \`<!-- agent-handoff -->\` are the readable part: what a person reads and reviews. Keep it short and plain.
- Sections below it are the agent handoff: data, states, rules, API, edge cases, acceptance checks. Reviewers do not approve it.
- No text outside a section.`;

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
    const server = new McpServer({ name: "specline", version: "0.1.0" }, { instructions: SPEC_FORMAT });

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
          "Read a document. By default the latest approved revision (or the latest when none is approved). Ask for part 'handoff' to get only the agent handoff, or one section by its key.",
        inputSchema: input(
          Schema.Struct({
            document: Schema.String.annotate({ description: "Slug or id" }),
            revision: Schema.optional(Schema.Union([Schema.Literals(["approved", "latest"]), Schema.Number])),
            part: Schema.optional(Schema.Literals(["readable", "handoff"])),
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
        description: `Create a new document in Draft from a Markdown spec file.\n\n${SPEC_FORMAT}`,
        inputSchema: input(Schema.Struct({ markdown: Schema.String })),
      },
      async (args) =>
        run(createDocument(actor!, args.markdown), (created) => text(`Created "${created.slug}" (revision 1, draft).`)),
    );

    server.registerTool(
      "submit_revision",
      {
        description:
          "Save a new revision of a document from the full Markdown file. Once a document is approved, a new revision is a proposal: the approved one stays live until the proposal passes review.",
        inputSchema: input(Schema.Struct({ document: Schema.String, markdown: Schema.String })),
      },
      async (args) =>
        run(submitRevision(actor!, args.document, args.markdown), (saved) => text(`Saved revision ${saved.revision} of "${saved.slug}" (${saved.state}).`)),
    );

    server.registerTool(
      "request_review",
      {
        description: "Ask people to review the latest revision. Reviewers approve the readable part only. Agents can request review but never approve.",
        inputSchema: input(
          Schema.Struct({
            document: Schema.String,
            reviewers: Schema.Array(Schema.String).annotate({ description: "Member emails" }),
          }),
        ),
      },
      async (args) =>
        run(requestReview(actor!, args.document, args.reviewers), (done) => text(`In review with ${done.reviewers.join(", ")}.`)),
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
