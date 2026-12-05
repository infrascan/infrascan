---
"@infrascan/mcp-tools": minor
"@infrascan/cli": patch
---

The MCP server now reads its graph through a `StateProvider`. Every tool call asks the provider for the state, so a provider can load the graph from anywhere and change it while the server runs. A provider serves one or more environments, each its own graph: `listEnvironments()` lists them, and `getState(environment?)` returns the state of the selected environment, or of the default one. A new `list_environments` tool lists them for the model, every other tool takes an optional `environment` argument that it passes to `getState`, and the server instructions name the environments when there is more than one. Providers throw the new `UnknownEnvironmentError` for an environment they do not serve.

`StaticStateProvider` serves one graph, already loaded, for the life of the server, as a single default environment; `infrascan mcp` uses it with the graph named by `--input`.

**Breaking:** `createInfrascanMcpServer` and `registerTools` take a `StateProvider` instead of a `ScanState`, and `createInfrascanMcpServer` is now async. Replace `createInfrascanMcpServer(buildScanState(graph))` with `await createInfrascanMcpServer(new StaticStateProvider(graph))`.
