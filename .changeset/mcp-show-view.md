---
"@infrascan/mcp-tools": minor
---

Add `show_view`, which draws an environment's latest snapshot in the conversation in clients that support MCP Apps: whole, through a saved view, or through translations. In the drawn graph the user shapes a view by clicking, and saves it with `fork_view` or `overwrite_view`. In other clients it responds with the same report as `preview_view`.

`createInfrascanMcpServer(store, { views, app })` takes the page of the app to draw with, and offers `show_view` only when given one. `registerViewApp` registers it on your own server, with `VIEW_APP_INSTRUCTIONS` for its instructions. `load_view_graph` is the app's own tool: it responds with the nodes and edges to draw.
