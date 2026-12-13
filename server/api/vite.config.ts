// Bundles server/api/main.ts with its routes and npm packages into dist-api/api.js (no app plugins, no public/): the server has only that file.
import { defineConfig } from "vite";

export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: { ssr: true, rolldownOptions: { input: { api: "server/api/main.ts" } }, outDir: "dist-api", emptyOutDir: true, target: "node22" },
});
