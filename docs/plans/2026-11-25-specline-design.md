# specline: design note

Date: 2026-11-25. Status: agreed in conversation, not yet reviewed as a full spec.

specline is a tool for product specifications and research: the source of truth for what a team is building, written mostly by agents over MCP and reviewed by people.

## Phases

1. Wireframes (this phase): simple greyscale HTML in `wireframes/`.
2. Proof of concept.
3. Decide what comes next.

A written research document and a full product spec are parked until after the wireframes.

## Decisions

**Audience.** One workspace for one team and its agents. No tenants, billing or public sign-up.

**Stack.** Node backend, React frontend, MCP server for agent access.

**Document.** The single core object. Type (spec or research), title, owner, status, template, one optional parent, typed links, and a list of sections.

**Structure.** One parent per document forms the tree. Typed links cross the tree: depends on, references, informed by, supersedes.

**Template.** An HTML file that defines the look and the named sections of a document type. Sections render as tabs. Templates are uploaded or created in the app and reused. A document may add sections the template does not declare; they become extra tabs.

**Content format.** One Markdown file with frontmatter. Frontmatter carries metadata (template, title, status, parent, links). Each top-level heading is a section. The body supports Mermaid and raw HTML.

**Revisions.** Every save creates a revision with its author and whether it came through an agent. Drafts are edited freely. A change to an approved document is a proposed revision that goes through review; the approved revision stays live until replaced. MCP readers get the latest approved revision by default.

**Status.** Draft, In Progress, In Review, then Approved or Rejected. Specs and research share the lifecycle. A rejected document can be reopened as a new draft revision.

**Three parts.** A spec has a Design part (what it does and why: Overview, Behaviour, Screens, Questions), an Implementation part (how it is built: Architecture, Flows, Data, Changes) and Instructions (one Markdown document that is the input for the agent that builds it, shown as raw text without tabs). People read and review Design and Implementation; Instructions are not reviewed. A part with no sections is not shown. Research documents are a Design part only. (Decided 2026-11-26; parts renamed and Instructions made one document 2026-11-27.)

**Diagrams.** Every diagram is a Mermaid definition in the spec, drawn by specline with a template (steps, system, sequence, data) that fixes sizes and limits name lengths; names are checked when a spec is saved. Uploaded files are screenshots and photos only, never pictures of diagrams. (Decided 2026-11-26.)

**Review.** Review covers the Design and Implementation parts; Instructions are not approved by reviewers. The author requests review from named reviewers. Comments are threads anchored to a section and can be resolved. Each reviewer approves or requests changes; any reviewer can reject with a reason. Only people approve or reject.

**Agents.** An agent acts on behalf of a member (OAuth) and is recorded as "member, via agent". Over MCP it can search and read documents, the tree and templates, create documents, submit revisions, set parent and links, move a document from Draft to In Review, and reply to review comments. It cannot approve, reject or delete.

**Canvas.** A read-only, fullscreen, automatically laid out map of the tree, running top to bottom. Nodes show title, type and status. Search and filters only highlight matching nodes; they never hide anything. Link types can be toggled. Clicking a node opens the document in a side panel. Structure is changed in the document or over MCP, never on the canvas.

## Out of scope

- Anything after Approved: task breakdown, dispatch, implementation tracking. A software factory would be a separate product that reads approved specs.
- Multi-tenancy and billing.
- Editing on the canvas.
- Final visual design.

## Wireframed screens

1. Documents (tree outline and list)
2. Document view (template tabs, metadata, revisions)
3. New document (upload, section mapping, source and preview)
4. Review (section comments, changes, decisions)
5. Canvas
6. Templates
7. Agents and members
