/**
 * One script holding the app and everything it uses, which build-html.mjs
 * puts in the page: an MCP App is a single HTML document that loads nothing.
 */
export default {
  entry: { app: "src/main.ts" },
  format: ["iife"],
  platform: "browser",
  target: "es2020",
  outDir: "dist",
  minify: true,
  dts: false,
  sourcemap: false,
  clean: true,
  noExternal: [/.*/],
};
