# @infrascan/graph-renderer

## 0.1.0

### Minor Changes

- [#264](https://github.com/infrascan/infrascan/pull/264) [`c239c7a92c33636857b1b5e6ea1d75da764d8724`](https://github.com/infrascan/infrascan/commit/c239c7a92c33636857b1b5e6ea1d75da764d8724) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add `@infrascan/graph-renderer`, a small WebGL renderer built for large, nested infrastructure graphs. It lays out boxes within boxes in a single deterministic pass, draws nodes and edges with instancing, sends only what is in or near the view to the GPU, and takes node icons from spritesheets. It reads the elements `@infrascan/cytoscape-serializer` writes.

  Nodes can be hidden and shown, which hides their edges and everything inside them. Edges from a node to itself are drawn as loops. `click` and `dblclick` events carry the node under the pointer and can stop the renderer's own response.

  `createViewer` adds search, zoom controls, light and dark themes, and a panel describing the selected node, with buttons of your own for it through `actions`. An AWS preset ships the default icons and styles.
