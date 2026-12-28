import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { expect, it } from "vitest";
import { discoveryInstall } from "./agents";
import { discoveryArchive, skillArchive } from "../skill-download";

it("ships two portable skills with working references and a standalone HTML renderer", () => {
  const files = unzipSync(skillArchive());
  const writer = strFromU8(files["specline-write-spec/SKILL.md"]!);
  const example = strFromU8(files["specline-write-spec/references/example.md"]!);
  for (const diagram of ["erDiagram", "sequenceDiagram"]) {
    expect(writer).toContain(diagram);
    expect(example).toContain("```mermaid\n" + diagram);
  }
  expect(writer).toContain("migration");
  const skills = ["specline-write-spec", "specline-review-spec"];
  expect(new Set(Object.keys(files).map((path) => path.split("/")[0]))).toEqual(new Set(skills));
  for (const skill of skills) {
    expect(strFromU8(files[`${skill}/SKILL.md`]!)).toContain(`name: ${skill}`);
    expect(files[`${skill}/agents/openai.yaml`]).toBeDefined();
    expect(files[`${skill}/references/review.md`]).toBeDefined();
    expect(files[`${skill}/references/discovery.md`]).toBeDefined();
  }

  const dir = mkdtempSync(join(tmpdir(), "specline-skills-"));
  try {
    for (const [path, bytes] of Object.entries(files)) {
      expect(path).not.toMatch(/\.\.|permissioning-review|\.(png|html)$/);
      if (path.endsWith(".md")) {
        const markdown = strFromU8(bytes).replace(/```[^]*?```/g, "");
        for (const [, href] of markdown.matchAll(/\]\(([^ )#]+)/g)) {
          if (!href || href.startsWith("https://")) continue;
          const target = posix.join(posix.dirname(path), href);
          expect(files[target], `${path} links to ${href}`).toBeDefined();
        }
      }
      const output = join(dir, path);
      mkdirSync(dirname(output), { recursive: true });
      writeFileSync(output, bytes);
    }
    writeFileSync(join(dir, "spec.md"), "# Přístup\n\n## Check\n\n### Detail\n\nSee the result.\n\n## Finish\n\n```mermaid\nflowchart TD\n  A --> B\n```\n");
    execFileSync(process.execPath, ["specline-write-spec/scripts/render.cjs", "spec.md"], { cwd: dir });
    const html = readFileSync(join(dir, "spec.html"), "utf8");
    expect(html).toContain("Přístup");
    expect(html).toContain('<option value="check">01 Check</option>');
    expect(html).toContain('<option value="finish">02 Finish</option>');
    expect(html).not.toContain('<option value="detail">');
    expect(html).toContain('<pre class="mermaid">flowchart TD');
    expect(html).toContain("mermaid.run()");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("offers Discovery independently without disclosing workspace or login details", () => {
  const files = unzipSync(discoveryArchive());
  expect(Object.keys(files).sort()).toEqual(["specline-discover/SKILL.md", "specline-discover/agents/openai.yaml", "specline-discover/scripts/manifest.mjs"]);
  const guide = strFromU8(files["specline-discover/SKILL.md"]!);
  for (const term of ["graph_health", "configure_discovery", "review_discovery", "apply_discovery", "knowledgeGaps", "trace_impact", "resolve_discovery", "save_discovery_proposal", "get_discovery_proposal", "discard_discovery_proposals", "finish_discovery", "name: specline-discover", "list_knowledge", "get_knowledge", "write_knowledge", "expectedRevision", "parentSlug", "relatedSlugs", "Re-list immediately before creating", "kind module", "coverage table", "untouched goals", "```mermaid", "stateDiagram-v2"]) {
    expect(guide).toContain(term);
  }
  const install = discoveryInstall("https://person:pass@example.org:8080/private#token");
  expect(install).toContain("https://example.org:8080/specline-discover.zip");
  expect(install).not.toMatch(/person|pass@|private|token/);
});


it("packages a standalone preview manifest helper with stable ordered batches", () => {
  const script = unzipSync(discoveryArchive())["specline-discover/scripts/manifest.mjs"]!;
  const items = Array.from({ length: 101 }, (_, i) => ({ status: "added", path: i + ".ts" }));
  const result = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", strFromU8(script)], {
    input: JSON.stringify({ items }), encoding: "utf8",
  }));
  expect(result.requests.map((b: { items: unknown[] }) => b.items.length)).toEqual([100, 1, 0]);
  expect(result.requests[2].seal).toEqual({ batches: 2, count: 101, hash: "e5d2fe5c090dac7bc4def23ba68748c1d20c98798316b7fffc4eacbf2c146e38" });
});

it("fingerprints final local files and dependencies without including their contents", () => {
  const dir = mkdtempSync(join(tmpdir(), "local-preview-"));
  try {
    writeFileSync(join(dir, "manifest.mjs"), unzipSync(discoveryArchive())["specline-discover/scripts/manifest.mjs"]!);
    const run = () => JSON.parse(execFileSync(process.execPath, ["manifest.mjs", "--working-tree"], {
      cwd: dir, encoding: "utf8", input: JSON.stringify({ head: "a".repeat(40), dependencies: ["dep.ts"],
        items: [{ path: "new.ts", status: "added" }, { path: "gone.ts", status: "deleted" }] }),
    }));
    writeFileSync(join(dir, "dep.ts"), "private evidence");
    writeFileSync(join(dir, "new.ts"), "initial");
    const first = run();
    expect(JSON.stringify(first)).not.toContain("private evidence");
    writeFileSync(join(dir, "ignored"), "irrelevant");
    expect(run()).toEqual(first);
    writeFileSync(join(dir, "new.ts"), "updated");
    const second = run();
    expect(second.target.fingerprint).not.toEqual(first.target.fingerprint);
    writeFileSync(join(dir, "dep.ts"), "updated");
    expect(run().target.fingerprint).not.toEqual(second.target.fingerprint);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("allows only exact .env.example metadata and refuses local fingerprints for it", async () => {
  const { DiscoveryPath } = await import("@specline/contract");
  const { is } = await import("effect/Schema");
  const dir = mkdtempSync(join(tmpdir(), "manifest-metadata-"));
  try {
    writeFileSync(join(dir, "manifest.mjs"), unzipSync(discoveryArchive())["specline-discover/scripts/manifest.mjs"]!);
    const run = (path: string, local = false) => execFileSync(process.execPath, ["manifest.mjs", ...(local ? ["--working-tree"] : [])], {
      cwd: dir, encoding: "utf8", stdio: "pipe",
      input: JSON.stringify({ head: "a".repeat(40), items: [{ path, status: "modified" }] }),
    });
    writeFileSync(join(dir, ".env.example"), "sensitive placeholder");
    for (const path of [".env.example", "app/.env.example"]) {
      expect(is(DiscoveryPath)(path)).toBe(true);
      expect(JSON.parse(run(path)).requests[0].items).toEqual([{ path, status: "modified" }]);
    }
    expect(() => run(".env.example", true)).toThrow(/metadata only/);
    for (const path of [".env", "app/.env.local", ".env.example.local", ".env.example/child", "../.env.example", "/.env.example"]) {
      expect(is(DiscoveryPath)(path)).toBe(false);
      expect(() => run(path)).toThrow(/Unsafe path/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("requires explicit rename metadata before mapping a citation from the old path", () => {
  const dir = mkdtempSync(join(tmpdir(), "manifest-rename-"));
  try {
    writeFileSync(join(dir, "manifest.mjs"), unzipSync(discoveryArchive())["specline-discover/scripts/manifest.mjs"]!);
    const base = "a".repeat(40), commit = "b".repeat(40), groupId = "c".repeat(64);
    writeFileSync(join(dir, "but"), `#!/usr/bin/env node
const status = {mergeBase:{commitId:"${base}"},stacks:[{branches:[{name:"test",commits:[{commitId:"${commit}"}]}]}]};
const show = {commit:"${commit}",files:[{path:"new.ts",status:"renamed",oldPath:process.env.TEST_RENAME}]};
console.log(JSON.stringify(process.argv[2] === "status" ? status : show));
`, { mode: 0o700 });
    const run = (oldPath?: string) => execFileSync(process.execPath, ["manifest.mjs", "--branch", "test", "--citations"], {
      cwd: dir, encoding: "utf8", stdio: "pipe", env: { ...process.env, PATH: dir + ":" + process.env.PATH, TEST_RENAME: oldPath },
      input: JSON.stringify([{ groupId, path: "old.ts", sha: base }]),
    });
    expect(() => run()).toThrow(/oldPath/);
    expect(() => run(".env")).toThrow(/Unsafe path/);
    expect(JSON.parse(run("old.ts")).requests[0].items).toEqual([{ groupId, path: "new.ts", oldPath: "old.ts", status: "renamed" }]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
