/**
 * A single self-contained script for pages that have no bundler, such as the
 * one `infrascan render` writes: it defines the global `InfrascanGraph`.
 */
export default {
  entry: { "infrascan-graph": "src/index.ts" },
  format: ["iife"],
  globalName: "InfrascanGraph",
  platform: "browser",
  target: "es2020",
  outDir: "dist/browser",
  minify: true,
  dts: false,
  sourcemap: false,
  clean: false,
};
