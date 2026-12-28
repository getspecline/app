# One page, one menu

Use the document title and a one-line summary. The reader builds its only navigation menu from distinct second-level headings. Name each topic after an action or a question. Do not repeat the title in the body.

1. Check the workspace guide, tree, existing specs and comments. Start writing only once the scope is settled.
2. Send one outline entry with part `design`, title `Summary` and a brief intent. These are compatibility fields for the existing API. Never add a second part or turn individual topics into tabs.
3. Send the complete body in one write_section with those same fields. Start with `##` and omit the container heading. A file import uses frontmatter and one `# Summary` wrapper. See [the example](example.md).
4. When a question remains, use the literal headers `#`, `Question`, `Status` with `Open` in the status cell. Optional `Blocks` and `Until answered` cells appear below the question. Do not repeat confirmed choices here.
5. Explain the technical path in each affected topic. Use fenced Mermaid `sequenceDiagram` blocks for service interactions and `erDiagram` for schema changes. Show real keys and relationships, mark proposed names, and cover migration, backfill, compatibility and failure recovery. Include a short explanation beside each diagram.
6. Verify the diagrams render in the reader, including schema fit and full screen. Check menu labels, refusals and changed inputs. Finish and read back the latest draft. Verify that only one container remains and the question count matches. Leave approval to people.
