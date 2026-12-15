---
"@infrascan/mcp-tools": minor
"@infrascan/cli": minor
---

Breaking: the query tools' `graph` argument is now required, and says what kind of graph it names with `type`: `{ type: "snapshot", id }` for one scan, `{ type: "view", environment, name }` for a saved view at its latest version over the environment's latest snapshot, or `{ type: "pinned_view", id }` for one exact build of a view. Reading a view by name keeps working when the view is overwritten or the environment is scanned again, so the model no longer has to track view ids. A tool no longer falls back to the only snapshot when `graph` is left out. `ResolveState` now takes a `GraphSelector`, which `GraphSelectorSchema` validates.
