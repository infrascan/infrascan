---
"@infrascan/cli": minor
---

`infrascan render` now writes a page that draws the graph with `@infrascan/graph-renderer` instead of Cytoscape. The page is a single file holding the renderer, the styles and the AWS icons, so it no longer loads Cytoscape, the stylesheet or each icon from the network. The graph file format is unchanged, and existing `graph.json` files and snapshots render as before.

The page no longer exposes a Cytoscape instance, and Cytoscape-format stylesheets are not read.
