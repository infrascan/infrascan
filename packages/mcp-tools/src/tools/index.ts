import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerGraphFilters } from "./graph";
import { registerGetInfrastructureEntities } from "./nodes";
import { registerSearchInfrastructure } from "./search";
import { registerVpcResourceFilters } from "./vpc";
import type { StateProvider } from "../providers/types";

/**
 * Registers every infrastructure graph tool on `server`, each reading the
 * state `provider` returns at the time of the call.
 * Works on any MCP server, not only createInfrascanMcpServer's: use it to
 * offer the tools under your own server's name, next to its own tools.
 * Tools carry no server instructions: pass
 * buildServerInstructions(await provider.getState()) in your server's
 * instructions so the model knows when to use them.
 */
export function registerTools(
  server: McpServer,
  provider: StateProvider,
): void {
  registerSearchInfrastructure(server, provider);
  registerGetInfrastructureEntities(server, provider);
  registerVpcResourceFilters(server, provider);
  registerGraphFilters(server, provider);
}
