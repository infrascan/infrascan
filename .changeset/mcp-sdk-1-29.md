---
"@infrascan/mcp-tools": minor
"@infrascan/cli": patch
---

Require `@modelcontextprotocol/sdk` 1.29 or later, the version MCP Apps (`@modelcontextprotocol/ext-apps` 1.x) needs, so the tools can offer interactive views of the graph.

**Breaking (`@infrascan/mcp-tools`):** the `@modelcontextprotocol/sdk` peer dependency is now `^1.29.0`. Servers on SDK 1.28 must upgrade it.
