---
"@infrascan/core": minor
---

Add a `cloneNodes` option to `Graph`. `Graph({ cloneNodes: false })` builds a graph whose nodes are shallow copies of the nodes given to `addNode`, sharing their components rather than deep cloning each one. Use it to build a graph over a large input that is only read, where cloning every node costs more than the work done on the graph: neither the input nor the graph's nodes may then be changed in place. The default is unchanged: `Graph()` still clones.
