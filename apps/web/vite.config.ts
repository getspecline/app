import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const WORKER = "http://localhost:1337";
// The Worker owns the API, auth, MCP and uploaded files. Better Auth checks the Origin header, so
// proxied requests carry the Worker's own origin.
const toWorker = { target: WORKER, changeOrigin: true, headers: { origin: WORKER } };

// Built into dist/, which the Worker serves as static assets. `pnpm dev:vite` serves it with hot
// reload on :5173 against the running Worker.
export default defineConfig({
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true, sourcemap: true },
  server: { proxy: { "/api": toWorker, "/mcp": toWorker, "/files": toWorker, "/.well-known": toWorker } },
});
