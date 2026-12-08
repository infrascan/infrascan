---
"@infrascan/cli": patch
---

`render` now drops edges whose source or target is not a node in the graph, so one dangling edge no longer stops the page from rendering.
