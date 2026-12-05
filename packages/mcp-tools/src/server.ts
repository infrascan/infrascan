import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { buildServerInstructions } from "./instructions";
import { registerTools } from "./tools/index";
import type { StateProvider } from "./providers/types";

/**
 * createInfrascanMcpServer
 *
 * Builds an MCP Server pre-loaded with the infrastructure graph tools, which
 * read the scan state from the given provider. The server is
 * transport-agnostic: callers attach any MCP transport (stdio, in-memory,
 * streamable HTTP) after construction.
 *
 * The provider decides where the graph comes from: StaticStateProvider serves
 * a graph the caller has already loaded. Each tool call asks the provider for
 * the current state, so a provider whose graph changes is reflected in the
 * tools' answers without restarting the server.
 *
 * A provider can serve several environments: the tools take an optional
 * environment argument, passed on to provider.getState, and list_environments
 * lists the environments to choose from.
 *
 * The server's instructions, from buildServerInstructions, tell the model
 * what the graph covers and when to use the tools. They are built from the
 * provider's environments, and the default environment's state, when the
 * server is created.
 *
 * To offer the tools on any other MCP server, under its own name and next to
 * its own tools, call registerTools instead.
 */
export async function createInfrascanMcpServer(
  provider: StateProvider,
): Promise<McpServer> {
  const [environments, state] = await Promise.all([
    provider.listEnvironments(),
    provider.getState(),
  ]);
  const server = new McpServer(
    {
      name: "infrascan-mcp-server",
      title: "Infrascan",
      version: "1.0.0",
    },
    { instructions: buildServerInstructions(state, environments) },
  );

  registerTools(server, provider);

  return server;
}
