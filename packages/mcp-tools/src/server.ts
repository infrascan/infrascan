import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { buildServerInstructions } from "./instructions";
import { registerTools } from "./tools/index";
import type { ScanState } from "./tools/state";

/**
 * createInfrascanMcpServer
 *
 * Builds an MCP Server pre-loaded with the infrastructure graph tools over the
 * given scan state. The server is transport-agnostic: callers attach any MCP
 * transport (stdio, in-memory, streamable HTTP) after construction.
 *
 * The caller is responsible for loading the graph and building its ScanState
 * (via buildScanState) before calling this function.  Keeping I/O out of
 * server construction makes the server straightforward to test by injecting a
 * hand-crafted ScanState.
 *
 * The server's instructions, from buildServerInstructions, tell the model
 * what the graph covers and when to use the tools.
 *
 * To offer the tools on any other MCP server, under its own name and next to
 * its own tools, call registerTools instead.
 */
export function createInfrascanMcpServer(state: ScanState): McpServer {
  const server = new McpServer(
    {
      name: "infrascan-mcp-server",
      title: "Infrascan",
      version: "1.0.0",
    },
    { instructions: buildServerInstructions(state) },
  );

  registerTools(server, state);

  return server;
}
