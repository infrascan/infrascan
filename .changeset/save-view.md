---
"@infrascan/mcp-tools": minor
"@infrascan/cli": minor
---

Let the model write views with `fork_view` and `overwrite_view`, instead of editing files. The user describes the view they want, the model tries rules with `preview_view`, then saves them. Views keep no history, so whether a change keeps the old view is the user's choice: `fork_view` saves a new view and changes no saved view, and `overwrite_view` replaces a saved view at its next version. Both write only view metadata, never cloud resources, and say so; both are annotated as reaching no outside system, and only `overwrite_view` as destructive. The view is built over the latest snapshot before it is saved, and saves run one at a time. Both respond with the view's new graph id.

`ViewStore` gains `write(environment, views)`. With views, the server's instructions gain `VIEW_INSTRUCTIONS`, and `registerSaveViews` registers both tools on your own server. `infrascan mcp` writes `views.json`, atomically.
