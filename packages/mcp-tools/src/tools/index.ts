import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerGraphFilters } from "./graph";
import { registerGetInfrastructureEntities } from "./nodes";
import { registerSearchInfrastructure } from "./search";
import { registerVpcResourceFilters } from "./vpc";
import type { ResolveState } from "./state";

/**
 * Registers every infrastructure graph query tool on `server`. Each tool
 * takes an optional `graph` argument naming a snapshot, and reads it through
 * `resolveState` (see createStateResolver), never from a store directly.
 *
 * Works on any MCP server, not only createInfrascanMcpServer's: use it to
 * offer the tools under your own server's name, next to its own tools. Also
 * register list_graphs (registerListGraphs) so the model can find snapshot
 * ids, and pass SERVER_INSTRUCTIONS in your server's instructions so the
 * model knows when to use the tools.
 */
export function registerTools(
  server: McpServer,
  resolveState: ResolveState,
): void {
  registerSearchInfrastructure(server, resolveState);
  registerGetInfrastructureEntities(server, resolveState);
  registerVpcResourceFilters(server, resolveState);
  registerGraphFilters(server, resolveState);
}
