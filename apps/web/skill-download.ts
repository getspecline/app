import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { strToU8, zipSync } from "fflate";
import type { Plugin } from "vite";
import { DISCOVERY_ARCHIVE, SKILLS_ARCHIVE } from "./src/agents.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const writer = "specline-write-spec";
const reviewer = "specline-review-spec";

// This archive is public. Only ship the writing guides and reader runtime, never
// the demo spec, private screenshots, workspace content or a checkout symlink.
const guides = [
  "README", "discovery", "writing", "templates", "visual", "technical",
  "review", "specline", "example", "skills", "preview",
];

export function skillArchive(watch?: (file: string) => void) {
  const files: Record<string, Uint8Array> = {};
  function read(file: string) {
    const absolute = resolve(root, file);
    watch?.(absolute);
    return readFileSync(absolute);
  }
  for (const name of [writer, reviewer]) {
    const instructions = read(`skills/${name}/SKILL.md`).toString()
      .replace("[Permissioning](../../design/spec-goal/reader.md)", "[the topic outline](references/templates.md)");
    files[`${name}/SKILL.md`] = strToU8(instructions);
    files[`${name}/agents/openai.yaml`] = read(`skills/${name}/agents/openai.yaml`);
  }
  for (const guide of guides) {
    // Keep references inside each skill so either folder can be moved independently.
    const text = read(`docs/specifications/${guide}.md`).toString()
      .replace(/^\| .*\]\(permissioning-review\.md\).*\n/gm, "")
      .replace(/\[([^\]]+)\]\((?:\.\.\/|permissioning-review\.md)[^)]*\)/g, "$1");
    const bytes = strToU8(text);
    for (const name of [writer, reviewer]) files[`${name}/references/${guide}.md`] = bytes;
  }
  files[`${writer}/scripts/render.cjs`] = read(`skills/${writer}/scripts/render.cjs`);
  const assets = `${writer}/assets`;
  for (const file of ["reader-components.cjs", "reader-gallery.js", "reader.css"]) {
    files[`${assets}/${file}`] = read(`design/spec-goal/${file}`);
  }
  // Match the exact libraries used by the local reader without requiring npm on the user's machine.
  const ui = createRequire(join(root, "packages/ui/package.json"));
  const mermaid = ui.resolve("mermaid/package.json");
  const marked = dirname(createRequire(mermaid).resolve("marked"));
  files[`${assets}/marked.cjs`] = read(join(marked, "marked.umd.js"));
  files[`${assets}/marked.LICENSE.md`] = read(join(marked, "../LICENSE.md"));
  files[`${assets}/mermaid.min.js`] = read(join(dirname(mermaid), "dist/mermaid.min.js"));
  files[`${assets}/mermaid.LICENSE`] = read(join(dirname(mermaid), "LICENSE"));
  return zipSync(files, { level: 6, mtime: new Date(2000, 0, 1) });
}

export function discoveryArchive(watch?: (file: string) => void) {
  const files: Record<string, Uint8Array> = {};
  for (const path of ["specline-discover/SKILL.md", "specline-discover/agents/openai.yaml", "specline-discover/scripts/manifest.mjs"]) {
    const file = join(root, "skills", path);
    watch?.(file);
    files[path] = readFileSync(file);
  }
  return zipSync(files, { mtime: new Date(2000, 0, 1) });
}

const downloads = [[SKILLS_ARCHIVE, skillArchive], [DISCOVERY_ARCHIVE, discoveryArchive]] as const;

export function skillDownload(): Plugin {
  return {
    name: "specline-skills",
    generateBundle() {
      for (const [fileName, archive] of downloads) {
        this.emitFile({ type: "asset", fileName, source: archive((file) => this.addWatchFile(file)) });
      }
    },
    configureServer(server) {
      for (const [fileName, archive] of downloads) {
        server.middlewares.use(`/${fileName}`, (_req, res) => {
          res.setHeader("Content-Type", "application/zip");
          res.end(archive());
        });
      }
    },
  };
}
