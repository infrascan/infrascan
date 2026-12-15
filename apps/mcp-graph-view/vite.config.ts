import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { CSP, CYTOSCAPE_SCRIPT } from "./src/remote.ts";

/**
 * Loads Cytoscape from its CDN, and writes the CSP the page needs to
 * dist/csp.json, both from src/remote.ts, so the two cannot drift apart.
 */
function remoteResources(): Plugin {
  return {
    name: "infrascan-remote-resources",
    transformIndexHtml() {
      return [
        {
          tag: "script",
          attrs: {
            src: CYTOSCAPE_SCRIPT.src,
            integrity: CYTOSCAPE_SCRIPT.integrity,
            crossorigin: "anonymous",
            referrerpolicy: "no-referrer",
          },
          injectTo: "head",
        },
      ];
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "csp.json",
        source: `${JSON.stringify(CSP, null, 2)}\n`,
      });
    },
  };
}

/**
 * Builds dist/index.html, one self-contained page an MCP server serves as
 * its MCP App resource: every script and style the page has is inlined.
 */
export default defineConfig({
  plugins: [remoteResources(), viteSingleFile()],
  build: { outDir: "dist", emptyOutDir: true },
});
