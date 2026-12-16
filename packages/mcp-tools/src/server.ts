import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  InitializeRequestSchema,
  type InitializeRequest,
  type InitializeResult,
} from "@modelcontextprotocol/sdk/types.js";
import { SERVER_INSTRUCTIONS, VIEW_INSTRUCTIONS } from "./instructions";
import { createStateResolver, type GraphStore } from "./store";
import { registerTools } from "./tools/index";
import { registerListGraphs } from "./tools/list-graphs";
import {
  clientDrawsViewApp,
  registerViewApp,
  VIEW_APP_INSTRUCTIONS,
  type ViewApp,
} from "./tools/view-app";
import { registerPreviewView, registerSaveViews } from "./tools/view-tools";
import { serialisedUpdates, withViews, type ViewStore } from "./views";

/**
 * Lets `adapt` see each initialize request before the server answers it,
 * and change the answer, e.g. its instructions, by the client's
 * capabilities. The SDK's own handler still answers, so the server records
 * the client's capabilities and negotiates the protocol version as usual.
 */
function onInitialize(
  server: McpServer,
  adapt: (request: InitializeRequest) => Partial<InitializeResult>,
): void {
  // The SDK offers no public hook that runs before it answers initialize.
  const sdk = server.server as unknown as {
    _oninitialize?: (request: InitializeRequest) => Promise<InitializeResult>;
  };
  if (typeof sdk._oninitialize !== "function") {
    throw new Error(
      "@modelcontextprotocol/sdk no longer answers initialize in Server._oninitialize",
    );
  }
  const answer = sdk._oninitialize.bind(server.server);
  server.server.setRequestHandler(InitializeRequestSchema, async (request) => {
    const changes = adapt(request);
    return { ...(await answer(request)), ...changes };
  });
}

export interface InfrascanMcpServerOptions {
  /**
   * Where each environment's views are kept. With it, the server serves the
   * views of each environment's latest snapshot, and lets the model write
   * them with preview_view, fork_view and overwrite_view.
   */
  views?: ViewStore;
  /**
   * The page of the view app. With it and `views`, the server offers
   * show_view to a client that advertises MCP Apps support at initialize: it
   * draws a graph in the conversation, and lets the user shape and save a
   * view by clicking. Other clients are offered neither show_view, the
   * app's page nor the app's instructions.
   */
  app?: ViewApp;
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
 * cached by its id.
 *
 * With `options.views`, it also serves each environment's views, and lets the
 * model write them with preview_view, fork_view and overwrite_view. With
 * `options.app` as well, it shows them in the conversation with show_view,
 * to a client that draws MCP Apps. Whether it does is read from the client's
 * capabilities at initialize, so give each session its own server.
 *
 * To offer the tools on any other MCP server, under its own name and next to
 * its own tools, call registerTools and registerListGraphs instead.
 */
export function createInfrascanMcpServer(
  store: GraphStore,
  options: InfrascanMcpServerOptions = {},
): McpServer {
  const instructions = (drawsApp: boolean) =>
    [
      SERVER_INSTRUCTIONS,
      ...(options.views == null ? [] : [VIEW_INSTRUCTIONS]),
      ...(drawsApp ? [VIEW_APP_INSTRUCTIONS] : []),
    ].join("\n\n");
  const server = new McpServer(
    {
      name: "infrascan-mcp-server",
      title: "Infrascan",
      version: "1.0.0",
    },
    { instructions: instructions(false) },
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
  if (options.app != null) {
    const { page, showView, loadViewGraph } = registerViewApp(
      server,
      viewed,
      resolveState,
      options.views,
      update,
      options.app,
    );
    const offered = [page, showView, loadViewGraph];
    // Withdrawn until a client says it draws the app. Not connected yet, so
    // no client is told the lists changed.
    offered.forEach((registered) => registered.disable());
    onInitialize(server, ({ params }) => {
      const drawsApp = clientDrawsViewApp(params.capabilities);
      // Set, not enable(): a client lists nothing before it is initialized,
      // so there is no change to notify it of.
      for (const registered of offered) {
        registered.enabled = drawsApp;
      }
      return { instructions: instructions(drawsApp) };
    });
  }
  return server;
}
