---
"@infrascan/mcp-tools": minor
"@infrascan/cli": minor
---

Add `preview_view`, so a model can iterate on a view the user describes before writing it. It tries translations on an environment's latest snapshot without saving them, or shows a saved view's translations, and reports node and edge counts before and after, the nodes each rule collapsed into, and a warning for each rule that collapsed nothing.

`createInfrascanMcpServer(store, { views })` takes a `ViewStore`, whose `read(environment)` returns the environment's views, and serves them with `preview_view`. `withViews` now takes a `ViewStore` too. `registerPreviewView` registers the tool on your own server.
