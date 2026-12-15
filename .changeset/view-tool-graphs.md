---
"@infrascan/mcp-tools": minor
---

Breaking: `fork_view` and `overwrite_view` respond with `graph`, the argument that reads the saved view by name (`{ type: "view", environment, name }`), and `pinned`, the argument that reads only the build just saved (`{ type: "pinned_view", id }`), instead of the view's `id`. The view instructions tell the model to read a view by name, so a view it has saved keeps working after it is overwritten or the environment is scanned again.
