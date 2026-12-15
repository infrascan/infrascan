---
"@infrascan/cli": patch
---

`infrascan mcp` answers faster and uses less memory on large graphs, with the same responses: see the `@infrascan/mcp-tools` changes. The local store also reads each committed snapshot's manifest once, as a committed snapshot never changes: listing the store again reads each environment's snapshots folder, and only the manifests of snapshots it has not listed before. Snapshots added or deleted while the server runs are still picked up on the next call.
