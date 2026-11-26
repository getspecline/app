import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Built into dist/, which the Worker serves as static assets. `pnpm dev` rebuilds on change.
export default defineConfig({
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true, sourcemap: true },
});
