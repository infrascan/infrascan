---
"@infrascan/mcp-tools": minor
---

`list_graphs` also responds with `environments`: each environment's name and the id of its latest snapshot. The view tools (`preview_view`, `fork_view` and `overwrite_view`) now require their `environment` argument, one of those environments, even when the store holds only one, so the model always says which environment a view is for.
