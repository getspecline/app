// Bundles the server into one file. pg stays outside: it is installed next to the bundle in the image.
import { copyFile } from "node:fs/promises";
import { build } from "esbuild";

await build({
  entryPoints: ["src/main.ts"],
  outfile: "dist/main.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  sourcemap: true,
  external: ["pg", "pg-native"],
  // Some dependencies are CommonJS and call require(). Aliased: a bundled module imports createRequire too.
  banner: { js: "import { createRequire as bannerCreateRequire } from 'node:module'; const require = bannerCreateRequire(import.meta.url);" },
});

await copyFile("src/context-worker.mjs", "dist/context-worker.mjs");
