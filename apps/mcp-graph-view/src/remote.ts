/**
 * Everything the page loads from other origins, and the Content Security
 * Policy an MCP host must allow for it. The build injects the Cytoscape
 * script into the page and writes `csp` to dist/csp.json, so the server
 * declares exactly the origins the page uses.
 */

/** Cytoscape, pinned and checked with subresource integrity. */
export const CYTOSCAPE_SCRIPT = {
  src: "https://cdnjs.cloudflare.com/ajax/libs/cytoscape/3.30.2/cytoscape.min.js",
  integrity:
    "sha512-EY3U1MWdgKx0P1dqTE4inlKz2cpXtWpsR1YUyD855Hs6RL/A0cyvrKh60EpE8wDZ814cTe1KgRK+sG0Rn792vQ==",
} as const;

/**
 * Infrascan's graph stylesheet, the one `infrascan render` uses. It styles
 * nodes by `data(type)` and draws icons from the same origin.
 */
export const STYLESHEET_URL =
  "https://cdn.infrascan.io/graph-styles/default.json";

/** The origin the stylesheet's icons load from. */
const ICON_ORIGIN = "https://cdn.infrascan.io";

/**
 * The page's `_meta.ui.csp`: `resourceDomains` for the script and icons,
 * `connectDomains` for fetching the stylesheet.
 */
export const CSP = {
  resourceDomains: [
    ...new Set([new URL(CYTOSCAPE_SCRIPT.src).origin, ICON_ORIGIN]),
  ],
  connectDomains: [new URL(STYLESHEET_URL).origin],
};
