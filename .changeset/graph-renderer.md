---
"@infrascan/graph-renderer": minor
"@infrascan/spritesheet": minor
"@infrascan/cli": minor
---

Replace Cytoscape with `@infrascan/graph-renderer`, a small WebGL renderer built for large, nested infrastructure graphs. It lays out boxes within boxes in a single deterministic pass, draws nodes and edges with instancing, and takes node icons from spritesheets. It comes with search, zoom controls, light and dark themes, and a panel describing the selected node.

Add `@infrascan/spritesheet`, a command line tool and library that builds a spritesheet image and its frame data from a folder or manifest of icons.

`infrascan render` now writes a page that draws the graph with the new renderer. The page is a single file holding the renderer, the styles and the AWS icons, so it no longer loads Cytoscape, the stylesheet or each icon from the network. The graph file format is unchanged, and existing `graph.json` files and snapshots render as before.
