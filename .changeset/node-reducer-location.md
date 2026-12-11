---
"@infrascan/node-reducer-plugin": patch
---

Give collapsed nodes a location, so filters on region or availability zone find them.

When every collapsed node is in the same region, the new node takes that region and every availability zone any of them is in. Nodes in different regions, or without a region, collapse into a node without a location.
