---
"@infrascan/mcp-tools": minor
---

Tell models when to use the tools. `createInfrascanMcpServer` now sends server instructions describing the graph as the user's own cloud infrastructure (a point-in-time scan), naming the providers, accounts and regions it covers and the questions the tools answer. They are exported as `buildServerInstructions` for servers that use `registerTools`. Tool descriptions now say they search the user's cloud resources, and every tool has a title and `idempotentHint` and `openWorldHint: false` annotations.
