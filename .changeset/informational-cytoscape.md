---
"@infrascan/cytoscape-serializer": minor
---

Add `serializeInformationalGraph(graph)`, which turns an informational graph, `{ nodes, edges }`, into Cytoscape elements. It emits what `serializeGraph` emits for the graph the informational graph came from, so a view built by `@infrascan/mcp-tools` (with nodes collapsed, hidden or removed) can be drawn like a snapshot. It leaves the graph it is given unchanged.

Both serializers now leave out a node's `parent` when it is not among the emitted nodes, or is the node itself: an informational node, one a view removed, a region with no node, or an account whose default parent was its own id. Cytoscape already drew such a node as top-level, so graphs render as before, but `data.parent` now always names a node in the graph.
