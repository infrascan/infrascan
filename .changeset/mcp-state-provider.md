---
"@infrascan/mcp-tools": minor
"@infrascan/cli": patch
---

The MCP server now reads its graph through a `StateProvider`, an object whose `getState()` returns the scan state (or a promise of it). Every tool call asks the provider for the state, so a provider can load the graph from anywhere and change it while the server runs. `StaticStateProvider` serves one graph, already loaded, for the life of the server; `infrascan mcp` uses it with the graph named by `--input`.

**Breaking:** `createInfrascanMcpServer` and `registerTools` take a `StateProvider` instead of a `ScanState`, and `createInfrascanMcpServer` is now async. Replace `createInfrascanMcpServer(buildScanState(graph))` with `await createInfrascanMcpServer(new StaticStateProvider(graph))`.
