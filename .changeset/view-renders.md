---
"@infrascan/mcp-tools": minor
"@infrascan/cli": minor
---

Record the last snapshot each view was built over without an error, and at which version, in its `lastRendered`: `fork_view` and `overwrite_view` record it, and so does `preview_view` when it previews a saved view as it is. When a view cannot be built over a new snapshot, the error tells the model when it last was and to fix it with `preview_view` and `overwrite_view`.

Reading a view through the query tools writes nothing, so they stay read-only. `preview_view` is now annotated as writing, but only view metadata: it destroys nothing, is idempotent and reaches no outside system, and its title and description say so.

`serialisedUpdates(views)` runs read-change-write updates of a `ViewStore` one at a time. `registerPreviewView` and `registerSaveViews` take one.
