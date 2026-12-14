import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the UI runs on 5173 and forwards /api to the local server on 8787.
export default defineConfig({
  plugins: [react()],
  server: { host: "127.0.0.1", port: 5173, proxy: { "/api": "http://127.0.0.1:8787" } },
  // Fonts must be files served from this origin: the content security policy allows only font-src 'self'.
  build: { outDir: "dist", sourcemap: false, assetsInlineLimit: 0 },
});
