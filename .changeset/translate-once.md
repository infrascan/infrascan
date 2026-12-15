---
"@infrascan/mcp-tools": minor
---

Build a view, and report what its translations did, in one pass over one build of the graph.

`preview_view`, `fork_view` and `overwrite_view` used to rebuild and re-serialise the whole graph for every translation, deep cloning every node twice each time. The translations are now applied once, to one graph that shares its nodes' state with the snapshot, and the effect report is read from what each step took out and added. The reports, warnings and errors are the same.

`applyTranslations` copies no node: the graph it returns holds the same node objects for the nodes no translation took out, so a view costs little memory beside its snapshot. Treat the graph given and the graph returned as read-only.

`hide-isolated` counts each parent's children once and counts them down as it removes them, rather than listing a parent's remaining children after every removal, which cost the size of a region for each node removed from it.
