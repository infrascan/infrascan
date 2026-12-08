---
"@infrascan/cytoscape-serializer": patch
"@infrascan/cli": patch
---

The cytoscape serializer now drops edges whose source or target is not a node in its output (such as edges to informational nodes), so the graph it produces always loads in Cytoscape. `render` no longer filters edges itself.
