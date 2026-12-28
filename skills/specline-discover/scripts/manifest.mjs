// Local only. No shell interpolation, patches, author info, or source text in the output.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, lstatSync } from "node:fs";

const digest = value => createHash("sha256").update(JSON.stringify(value, (_, v) =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v)).digest("hex");

function checkPath(path) {
  // oxlint-disable-next-line no-control-regex
  if (typeof path !== "string" || path.length > 500 || /[\\:\x00-\x1f]/.test(path) ||
      path.split("/").some((part, i, parts) => !part || part === "." || part === ".." ||
        (/^\.env(?:\.|$)/.test(part) && !(part === ".env.example" && i === parts.length - 1)))) {
    throw Error("Unsafe path. Review the scope before transmitting.");
  }
}

function checkRename(path, oldPath) {
  if (!oldPath || oldPath === path) throw Error("Rename requires a distinct oldPath. Supply reviewed metadata.");
  checkPath(oldPath);
  checkPath(path);
}

function but(...args) {
  return JSON.parse(execFileSync("but", [...args, "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
}

// A single commit in an independent applied stack gives an unambiguous diff against mergeBase.
// For stacked changes and renames with missing metadata, supply reviewed JSON items via stdin.
function branchChanges(name) {
  const { mergeBase, stacks } = but("status");
  const stack = stacks.find(s => s.branches.some(b => b.name === name));
  const commits = stack?.branches.flatMap(b => b.commits);
  if (commits?.length !== 1 || commits[0].conflicted) throw Error("Expected an independent single-commit stack.");
  const { commit, files } = but("show", commits[0].commitId);
  if (commit !== commits[0].commitId) throw Error("Commit changed.");
  return { base: mergeBase.commitId, target: { kind: "commit", sha: commit }, branch: name,
    items: files.map(({ path, status, oldPath }) => ({ path, status, oldPath })) };
}

const input = process.argv[2] === "--branch" ? branchChanges(process.argv[3]) : JSON.parse(readFileSync(0, "utf8"));
if (process.argv[4] === "--citations") {
  const sources = JSON.parse(readFileSync(0, "utf8"));
  const changed = new Map(input.items.map(item => [item.path, item.status]));
  // Validate before grouping. Otherwise an unresolved rename can look like an unchanged old path.
  const renames = new Map();
  for (const { path, oldPath, status } of input.items) {
    if (status !== "renamed") continue;
    checkRename(path, oldPath);
    if (renames.has(oldPath)) throw Error("Ambiguous rename oldPath.");
    renames.set(oldPath, path);
  }
  input.items = sources.map(({ groupId, path, sha }) => {
    const status = changed.get(path);
    // A citation can refer to an unrelated stack. Do not infer equality from a missing diff.
    if (sha === input.target.sha) return { groupId, path, status: "same" };
    if (sha !== input.base) return { groupId, path, status: "unavailable" };
    if (renames.has(path)) return { groupId, oldPath: path, path: renames.get(path), status: "renamed" };
    if (status === "added" || status === "renamed") return { groupId, path, status: "unavailable" };
    return { groupId, path, status: status ?? "same" };
  });
}
const items = input.items.map(({ path, status, oldPath, groupId }) => {
  checkPath(path);
  if (!["added", "modified", "deleted", "renamed", "same", "unavailable"].includes(status)) throw Error("Unknown status");
  if (status === "renamed") checkRename(path, oldPath);
  else if (oldPath !== undefined) throw Error("Unexpected oldPath");
  if (groupId !== undefined && !/^[a-f0-9]{64}$/.test(groupId)) throw Error("Invalid group");
  return { path, status, oldPath, groupId };
});
// The caller reviews the final set of non-ignored changes and any dependencies.
if (process.argv[2] === "--working-tree") {
  if (!/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(input.head)) throw Error("Expected HEAD");
  const paths = new Set([...items.flatMap(i => i.oldPath ? [i.oldPath, i.path] : [i.path]), ...(input.dependencies ?? [])]);
  // A local fingerprint requires reading every file. Never silently omit the example.
  for (const path of paths) {
    checkPath(path);
    if (/(^|\/)\.env\.example$/i.test(path)) throw Error(".env.example is metadata only. Cannot fingerprint this working tree.");
  }
  const files = [...paths].sort().map(path => {
    let prefix = "";
    for (const part of path.split("/")) {
      prefix = prefix ? prefix + "/" + part : part;
      const stat = lstatSync(prefix, { throwIfNoEntry: false });
      if (!stat) {
        if (items.some(i => i.oldPath === path || (i.path === path && i.status === "deleted"))) return [path, null];
        throw Error("Missing file");
      }
      if (prefix === path ? !stat.isFile() : !stat.isDirectory()) throw Error("Unsupported file or symlink");
    }
    return [path, createHash("sha256").update(readFileSync(path)).digest("hex")];
  });
  items.sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  input.target = { kind: "working_tree", head: input.head, fingerprint: digest([input.head, items, files]) };
  input.base = input.head;
}
const batches = [];
for (let i = 0; i < items.length; i += 100) {
  batches.push({ batchId: "batch-" + batches.length, batchNo: batches.length, items: items.slice(i, i + 100) });
}
const seal = { batches: batches.length, count: items.length, hash: digest(items) };
console.log(JSON.stringify({ ...(["--branch", "--working-tree"].includes(process.argv[2]) ? { branch: input.branch, base: input.base, target: input.target } : {}),
  requests: [...batches, { batchNo: batches.length, batchId: "seal-" + seal.hash, items: [], seal }] }));
