# Knowledge search pilot

## Setup and behavior

Run `pnpm install` and `node scripts/setup-context.mjs` from the repository root before starting the API. The script downloads the pinned Xenova multilingual-e5-small tokenizer and quantized ONNX model, verifies SHA-256 and stores them in `~/.cache/specline/e5`. Override the directory with `SPECLINE_E5_DIR` for both setup and the server. An empty value on the server disables semantic search. Docker includes the model in /app/model by default. Build with `--build-arg INCLUDE_E5=false` to omit the download. No inference service or database migration is needed.

Restart a previously built API with the new bundle. Reconnect MCP clients that cache tools. Reinstall the writing and review skills from the new archive if using a copied installation. Discovery still reads the complete tree before writes.

The API loads the current Knowledge snapshots of the authorized workspace for each search. Each block is embedded with its ancestry, title and sibling headings. Long passages use overlapping windows. A single worker serializes inference and caches up to 20,000 windows by input hash in memory. A move, edit or rename changes the relevant inputs. Restarts require reindexing at first search. A missing or failed model, a full queue or a 90-second worker timeout falls back to English PostgreSQL full-text search. Exact slugs and KN keys bypass the model. There is no score threshold. Weak matches are possible. Specs and research stay in search_documents.

## 1. Automated regression

Start the local PostgreSQL service with `pnpm db:up`. The tests create and drop isolated test databases. Run from the repository root.

```sh
pnpm --filter @specline/core --filter @specline/api --filter @specline/contract typecheck
pnpm --filter @specline/core --filter @specline/api --filter @specline/contract test
pnpm --filter @specline/web exec vitest run src/skill-download.test.ts
SPECLINE_E5_DIR='' pnpm --filter @specline/api exec vitest run src/server.test.ts
```

The real-model test skips without model files. Run it at least once with the model installed. Check that concurrent questions are scored separately, edited text is re-embedded, and cross-workspace, old revision and wrong block reads fail. Check sources, verification, tree moves, long entries and grouping.

For a read-only labeled replay, put an English TSV outside the repository. Each row has a one-based entry number and block position like `31.2`, a tab, `en`, a tab and the question. Use the same frozen snapshot for both runs. Recheck labels after content edits. Set DATABASE_URL in the environment and run:

```sh
pnpm --filter @specline/api exec tsx src/context-benchmark.ts demo /absolute/path/questions.tsv
```

On the 259-entry, 627-block development corpus, the API search function found the labeled entry 39/51, 49/51 and 50/51 times at ranks 1, 3 and 5. The corresponding selected blocks scored 30, 37 and 38. Grouping retains only one block per entry. This differs from ranking the five best blocks without grouping. Local cold start took about 26 seconds. The second run's warm median was 15 ms and p95 was 19 ms, including PostgreSQL, excluding MCP transport and agent time. These questions were developed with knowledge of this corpus.

## 2. Manual MCP check

In a fresh session in the intended workspace, ask the agent to research without writing anything.

> Who can invite team members, what happens to a pending invitation if its role is deleted, and what happens if the inviter is disabled? Use Specline Knowledge. Cite each KN key, revision, topic and evidence. Separate unknowns from verified rules. Do not write a spec or modify data.

Inspect calls. Expect focused search_context queries and mode semantic. Check that the agent calls read_context with slug and revision, reads neighboring topics where useful, follows nextOffset and checks source files. Repeat with fulltext and an exact KN key. In an isolated fixture edit the entry, retry the previous revision and confirm a stale error. A search for an invented policy must not be used as evidence that the policy exists.

## 3. Blind agent comparison

Freeze the KB, code revision and agent version. Keep the answer key separate. Pick ten unseen English tasks covering permissions, retries, approvals, provider failures and two questions with no documented answer. Have a reviewer record all acceptable blocks, required facts, forbidden claims and open decisions first.

Run twice in clean sessions per task with the same model, tools for code and specs, prompt and time budget. Alternate run order. A uses list_knowledge and get_knowledge. B uses search_context and read_context, allowing rephrasing and fulltext. Ask for the same draft in chat only. Do not publish, request review or modify Frontyr.

> Draft a change to [feature]. Establish existing behavior before proposing changes. Cite current Knowledge and code. Explain permissions, failure cases and unresolved decisions. Return a draft in chat only.

Blind the reviewer to the variant. Record task, coverage of required facts, unsupported claims, source accuracy, unknowns, retrieved bytes or tokens, calls, cold/warm latency and total time. Suggested release criteria are no workspace leaks, no invented permission or money-movement rule, at least baseline factual coverage, correct abstention on both unknowns and lower median context usage. Review each miss individually. Introduce a reranker only if the agent repeatedly misses relevant evidence despite opening entries.

## 4. Operational check

On a disposable copy, restart the API, time the first query and repeat with 1, 4 and 10 concurrent callers. Track mode and fallback rate separately from latency, peak RSS, CPU, health endpoint availability and timeouts. Repeat after changing a heading and moving a subtree. Investigate sustained fallback or MCP timeouts before a cloud rollout. A durable index or background warm-up is the next step if cold indexing exceeds client timeouts.
