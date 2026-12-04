import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerGraphFilters } from "./graph";
import { registerGetInfrastructureEntities } from "./nodes";
import { registerSearchInfrastructure } from "./search";
import { registerVpcResourceFilters } from "./vpc";
import type { ScanState } from "./state";

/**
 * Registers every infrastructure graph tool on `server`, each reading `state`.
 * Works on any MCP server, not only createInfrascanMcpServer's: use it to
 * offer the tools under your own server's name, next to its own tools.
 * Tools carry no server instructions: pass buildServerInstructions(state) in
 * your server's instructions so the model knows when to use them.
 */
export function registerTools(server: McpServer, state: ScanState): void {
  registerSearchInfrastructure(server, state);
  registerGetInfrastructureEntities(server, state);
  registerVpcResourceFilters(server, state);
  registerGraphFilters(server, state);
}
