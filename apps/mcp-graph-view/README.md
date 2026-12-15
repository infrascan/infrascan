# @infrascan/mcp-graph-view

The [MCP App](https://github.com/modelcontextprotocol/ext-apps) page that draws an Infrascan graph inline in an AI assistant. Private: `@infrascan/mcp-tools` serves the built page as its `ui://` resource.

## Build

`pnpm build` writes two files to `dist/`:

- `index.html`: the page, self-contained apart from what `src/remote.ts` names. Its scripts and styles, the ext-apps client included, are inlined.
- `csp.json`: the `_meta.ui.csp` the server declares with it. Built from `src/remote.ts`, as is the Cytoscape script tag, so the two cannot drift apart:
  - `resourceDomains`: `cdnjs.cloudflare.com` for Cytoscape (pinned to 3.30.2 and checked with subresource integrity), and `cdn.infrascan.io` for icons.
  - `connectDomains`: `cdn.infrascan.io` for the graph stylesheet `infrascan render` uses.

## What the server provides

`src/contract.ts` defines it:

1. A tool that shows a graph has `_meta.ui.resourceUri` pointing at the page, and returns its graph argument in `structuredContent`: `{ graph: { type: "view", environment: "prod", name: "no-pr-previews" } }`.
2. The page calls the app-only tool `get_graph_elements` with that `{ graph }`. It answers with `structuredContent: { title, elements }`, the elements from `serializeInformationalGraph`, so they never enter the model's context. An error result's text is shown to the user, e.g. when a graph is too large to draw.

The page labels nodes a reduce rule collapsed with their count, shows a selected resource's details, tells the model which resource is selected where the host accepts context updates, follows the host's theme, and offers full screen where the host does.

## Test

- `pnpm test`: unit tests, and checks that the built page fetches nothing outside its CSP. Run `pnpm build` first.
- `pnpm test:browser`: loads the built page in Chromium, inside a minimal MCP Apps host (`browser-test/host.ts`) that enforces the page's CSP, and checks it draws a graph, its details, selection, display modes, theme and errors. Every request is served locally. Needs Chromium for the pinned Playwright: `pnpm exec playwright install chromium`. CI does not run it.
