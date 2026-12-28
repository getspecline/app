import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { skillDownload } from "./skill-download.ts";

const SERVER = "http://localhost:1337";
// The server owns the API, auth, MCP and uploaded files. Better Auth checks the Origin header, so
// proxied requests carry the server's own origin.
const toServer = { target: SERVER, changeOrigin: true, headers: { origin: SERVER } };

// Built into dist/, which the server serves. `pnpm dev:vite` serves it with hot
// reload on :5173 against the running server.
export default defineConfig({
  plugins: [react(), skillDownload()],
  build: { outDir: "dist", emptyOutDir: true, sourcemap: true },
  server: { proxy: { "/api": toServer, "/mcp": toServer, "/files": toServer, "/uploads": toServer, "/.well-known": toServer } },
});
