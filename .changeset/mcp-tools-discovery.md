---
"@infrascan/mcp-tools": minor
"@infrascan/cli": minor
---

Tell models when to use the MCP tools. `createInfrascanMcpServer`, which `infrascan mcp` serves, now sends server instructions describing the graph as the user's own cloud infrastructure (a point-in-time scan), naming the providers, accounts and regions it covers and the questions the tools answer. They are exported as `buildServerInstructions` for servers that use `registerTools`. Tool descriptions now say they search the user's cloud resources, and every tool has a title and `idempotentHint` and `openWorldHint: false` annotations.

**Breaking:** `search_nodes` is renamed `search_infrastructure` and `get_nodes` is renamed `get_infrastructure_entities`, so they no longer share names with general-purpose graph tools such as the reference memory server's. Update any client permission rules or prompts that name the old tools.
