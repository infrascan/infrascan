---
"@infrascan/mcp-view-app": minor
"@infrascan/mcp-tools": minor
"@infrascan/cli": minor
"@infrascan/graph-renderer": patch
---

Draw graphs in the conversation, and shape views by clicking. In a client that supports MCP Apps, the new `show_view` tool draws an environment's latest snapshot, whole, through a saved view or through translations, with the new `@infrascan/mcp-view-app`. In the graph the user removes a node, collapses the nodes like it, expands a collapsed node, hides resources connected to nothing, undoes changes, and saves the result with `fork_view` or `overwrite_view`. The app tells the model the translations and selected node, so a change asked for in words is answered by calling `show_view` again. In other clients `show_view` responds with the same report as `preview_view`.

`createInfrascanMcpServer(store, { views, app })` takes the app's page, and `registerViewApp` registers it on your own server, with `VIEW_APP_INSTRUCTIONS` for its instructions. `infrascan mcp` serves it. `load_view_graph` is the app's own tool: it responds with the nodes and edges to draw.

`createViewer` in `@infrascan/graph-renderer` takes `actions`, the buttons shown for the selected node, and returns `root`, `setTheme` and `getTheme`.
