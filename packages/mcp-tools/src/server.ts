import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SERVER_INSTRUCTIONS, VIEW_INSTRUCTIONS } from "./instructions";
import { createStateResolver, type GraphStore } from "./store";
import { registerTools } from "./tools/index";
import { registerListGraphs } from "./tools/list-graphs";
import { registerPreviewView, registerSaveViews } from "./tools/view-tools";
import { serialisedUpdates, withViews, type ViewStore } from "./views";

export interface InfrascanMcpServerOptions {
  /**
   * Where each environment's views are kept. With it, the server serves the
   * views of each environment's latest snapshot, and lets the model write
   * them with preview_view, fork_view and overwrite_view.
   */
  views?: ViewStore;
}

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
 * With `options.views`, it also serves each environment's views, and lets the
 * model write them with preview_view, fork_view and overwrite_view.
 *
 * To offer the tools on any other MCP server, under its own name and next to
 * its own tools, call registerTools and registerListGraphs instead.
 */
export function createInfrascanMcpServer(
  store: GraphStore,
  options: InfrascanMcpServerOptions = {},
): McpServer {
  const server = new McpServer(
    {
      name: "infrascan-mcp-server",
      title: "Infrascan",
      version: "1.0.0",
    },
    {
      instructions:
        options.views == null
          ? SERVER_INSTRUCTIONS
          : `${SERVER_INSTRUCTIONS}\n\n${VIEW_INSTRUCTIONS}`,
    },
  );

  if (options.views == null) {
    registerListGraphs(server, store);
    registerTools(server, createStateResolver(store));
    return server;
  }

  const update = serialisedUpdates(options.views);
  const viewed = withViews(store, options.views);
  const resolveState = createStateResolver(viewed);
  registerListGraphs(server, viewed);
  registerTools(server, resolveState);
  registerPreviewView(server, viewed, resolveState, options.views, update);
  registerSaveViews(server, viewed, resolveState, update);
  return server;
}
