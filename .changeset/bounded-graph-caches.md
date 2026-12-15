---
"@infrascan/mcp-tools": minor
---

Keep less, and read less, between calls.

- `createStateResolver` keeps the states of the 16 graphs last read, rather than every graph ever read: a view gets a new id with each change and each scan, so a long-running server kept every build of every view. `createStateResolver(store, { maxStates })` sets the number.
- `withViews` keeps the graphs of the snapshots last read, so building a view, or its next version, no longer reads and parses its snapshot again, and a snapshot and its views share one graph. Reading a view reads only its own environment's views, so another environment's invalid views no longer fail it.
- `fork_view` and `overwrite_view` refuse a name that does not suit them (taken, or not there to replace) before loading the snapshot and building the view, rather than after. When a save has both a wrong name and translations that cannot be applied, the error is now the one about the name.
