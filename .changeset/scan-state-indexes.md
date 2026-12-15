---
"@infrascan/mcp-tools": minor
---

Answer queries from indexes over the graph instead of copies and scans of it. The tools respond with the same text as before.

**Breaking:** `ScanState` no longer has `deserializedGraph`, a second, deep-cloned copy of every node kept only to walk edges. It gains `neighbours`, the ids each node shares an edge with, and `nodesByType`. `buildScanState` copies no node, so a state costs little more memory than its graph, and still refuses a graph with two nodes of one id, a node listed before its parent, or an edge to a node it lacks.

- `get_neighbouring_node_ids` walks `neighbours`.
- `list_vpc_resources` reads each kind from `nodesByType`, and works out what a VPC's flow logs, Elastic IPs, transit gateways and prefix lists are matched against once per call, rather than once for every node tested.
- `get_infrastructure_entities` looks ids up in an index built on a graph's first lookup, rather than scanning every node.
- `search_infrastructure` parses a glob once per call, rather than once per node, and summarises only the page it returns.
