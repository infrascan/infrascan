import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerListEnvironments } from "./environment";
import { registerGraphFilters } from "./graph";
import { registerGetInfrastructureEntities } from "./nodes";
import { registerSearchInfrastructure } from "./search";
import { registerVpcResourceFilters } from "./vpc";
import type { StateProvider } from "../providers/types";

/**
 * Registers every infrastructure graph tool on `server`, each reading the
 * state `provider` returns at the time of the call, for the environment the
 * call selects. list_environments lists the environments to select from.
 * Works on any MCP server, not only createInfrascanMcpServer's: use it to
 * offer the tools under your own server's name, next to its own tools.
 * Tools carry no server instructions: pass the result of
 * buildServerInstructions in your server's instructions so the model knows
 * when to use them.
 */
export function registerTools(
  server: McpServer,
  provider: StateProvider,
): void {
  registerListEnvironments(server, provider);
  registerSearchInfrastructure(server, provider);
  registerGetInfrastructureEntities(server, provider);
  registerVpcResourceFilters(server, provider);
  registerGraphFilters(server, provider);
}
