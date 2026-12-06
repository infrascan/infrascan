import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SERVER_INSTRUCTIONS } from "./instructions";
import { createStateResolver, type GraphStore } from "./store";
import { registerTools } from "./tools/index";
import { registerListGraphs } from "./tools/list-graphs";

/**
 * createInfrascanMcpServer
 *
 * Builds an MCP Server which serves the graphs in `store`: list_graphs lists
 * them, and every query tool reads the one named in its `graph` argument. The
 * server is transport-agnostic: callers attach any MCP transport (stdio,
 * in-memory, streamable HTTP) after construction.
 *
 * The store is asked on every call, so graphs stored after the server started
 * are served without restarting it. Each graph's ScanState is built once and
 * cached by its id. The server keeps no session state, so one server can
 * serve several sessions.
 *
 * To offer the tools on any other MCP server, under its own name and next to
 * its own tools, call registerTools and registerListGraphs instead.
 */
export function createInfrascanMcpServer(store: GraphStore): McpServer {
  const server = new McpServer(
    {
      name: "infrascan-mcp-server",
      title: "Infrascan",
      version: "1.0.0",
    },
    { instructions: SERVER_INSTRUCTIONS },
  );

  registerListGraphs(server, store);
  registerTools(server, createStateResolver(store));

  return server;
}
