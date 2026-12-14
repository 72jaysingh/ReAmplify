// Bundles the API server into one file for hosting. The hosting adapter then packages it with the built web app.
import { build } from "esbuild";
await build({
  entryPoints: ["apps/server/src/main.ts"],
  outfile: "dist-server/main.mjs",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  sourcemap: false,
  logLevel: "info",
  // Some bundled CommonJS dependencies call require() at runtime. This keeps them working in an ES module.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
