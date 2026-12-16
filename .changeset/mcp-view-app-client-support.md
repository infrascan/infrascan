---
"@infrascan/mcp-tools": minor
"@infrascan/cli": patch
---

Offer `show_view` only to clients that support MCP Apps. `createInfrascanMcpServer` reads the `io.modelcontextprotocol/ui` extension from the client's capabilities at initialize: a client that does not advertise it with the `text/html;profile=mcp-app` MIME type is offered neither `show_view`, `load_view_graph`, the app's page nor the app's instructions; it still has `preview_view` and the other view tools.

`registerViewApp` now returns what it registers, so a server of your own can withdraw it, and `clientDrawsViewApp` is exported to decide when.

The view app is now registered with the helpers of `@modelcontextprotocol/ext-apps` (`registerAppTool`, `registerAppResource`, `getUiCapability`), a new dependency, so `load_view_graph` also carries the legacy `ui/resourceUri` key. ext-apps is ESM-only: the CommonJS build now needs a Node.js that can `require()` ES modules (20.19 or 22.12 and later).
