# @infrascan/graph-renderer

A small WebGL renderer for infrastructure graphs: many nodes, many edges, and boxes nested inside boxes (account, region, VPC, subnet). It has no dependencies and is about 20 kB gzipped.

- **Nested boxes and edges.** A node that other nodes name as their `parent` is drawn as a box around them, to any depth. Edges connect any two nodes, boxes included.
- **Fast on large graphs.** Boxes and edges are each drawn in one instanced draw call, and nodes in one call per spritesheet. Edge curves are computed on the GPU. Only the boxes, nodes, edges and text in or near the view are drawn, so the cost of a frame follows what is on screen, not the size of the graph. The layout is one deterministic pass with no simulation: in a test with 59,000 nodes and 72,000 edges, the graph was laid out and ready to draw in about half a second.
- **Spritesheet icons.** Node icons come from spritesheets built with [`@infrascan/spritesheet`](../spritesheet), so thousands of nodes share one texture. A node can also name any image URL as its icon.
- **Styleable.** A light and a dark theme, and rules that set icon, colour, shape and size by node type or data.

## Usage

```ts
import { createViewer } from "@infrascan/graph-renderer";
import style from "@infrascan/graph-renderer/presets/aws/style.json";
import icons from "@infrascan/graph-renderer/presets/aws/icons.json";
import iconsImage from "@infrascan/graph-renderer/presets/aws/icons.png";

createViewer(document.getElementById("graph"), {
  graph, // the output of @infrascan/cytoscape-serializer, or { nodes, edges }
  style,
  spritesheets: [{ data: icons, image: iconsImage }],
});
```

`createViewer` adds search, zoom buttons, a theme switch and a panel describing the selected node. For the canvas alone, use `GraphRenderer`:

```ts
import { GraphRenderer } from "@infrascan/graph-renderer";

const renderer = new GraphRenderer(element, { theme: "light" });
renderer.setGraph({
  nodes: [
    { id: "vpc", label: "Production VPC", type: "vpc" },
    { id: "api", label: "API", type: "service", parent: "vpc" },
    { id: "db", label: "Orders", type: "database", parent: "vpc", icon: "/icons/db.svg" },
  ],
  edges: [{ source: "api", target: "db", label: "queries" }],
});
renderer.on("select", (node) => console.log(node));
renderer.on("click", ({ node, originalEvent, preventDefault }) => {
  // node is null for a click on the background
  if (node != null && originalEvent.shiftKey) {
    preventDefault(); // leave the selection as it is
    renderer.hide(node.id);
  }
});
renderer.on("dblclick", ({ node }) => console.log(node));
```

Without a bundler, load `dist/browser/infrascan-graph.iife.js`, which defines the global `InfrascanGraph`.

Drag the background to pan, scroll or pinch to zoom, drag a node to move it, and drag a box by its title to move it with everything inside. Clicking a node lights it and what it connects to; clicking a box lights the edges that cross its border.

## Hiding nodes

```ts
renderer.hide("lambda-1"); // or a list of ids
renderer.hide(roleIds, { layout: false }); // keep every other node where it is
renderer.show("lambda-1");
renderer.show(); // everything
renderer.setHidden(ids); // hide exactly these
renderer.isHidden("lambda-1");
renderer.on("hidden", (nodes) => {});
```

A hidden node is not drawn, cannot be picked or searched for, and takes its edges with it. Hiding a box hides
everything inside it. Nodes can also start hidden, with `hidden: true` on the node. By default the rest of the graph
is laid out again to close the gaps, which undoes any dragging; `layout: false` leaves positions alone.

The viewer adds a Hide button to the details panel and a button to bring hidden nodes back.

## Styling

```ts
const style = {
  theme: { accent: "#22c55e", edgeCurvature: 0 },
  rules: [
    { type: "database", style: { icon: "db", shape: "circle" } },
    { type: "database", where: { "engine.type": "redis" }, style: { icon: "redis" } },
    { group: true, type: "vpc", style: { color: "#f59e0b" } },
  ],
};
```

Rules apply in order, and a later rule overrides an earlier one. `type` matches the node's type, `where` matches values in its data by dotted path, and `group` limits a rule to boxes or to nodes that hold nothing. `icon` is the name of a spritesheet frame, or an image URL. `theme` overrides any part of the light or dark theme: see `Theme` in the types.

## AWS preset

`presets/aws` holds style rules for the node types Infrascan produces and a spritesheet of the AWS icons they use. To change the icons, edit `presets/aws/icons.manifest.json` and run `pnpm run build:icons`.

## Limits

- WebGL 2 is required.
- An edge is a single curve between its two nodes. It is not routed around what lies between them.
- Edges from a node to itself are not drawn.
