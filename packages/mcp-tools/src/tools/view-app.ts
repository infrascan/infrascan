import type {
  McpServer,
  RegisteredResource,
  RegisteredTool,
} from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ClientCapabilities } from "@modelcontextprotocol/sdk/types.js";
import {
  getUiCapability,
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from "@modelcontextprotocol/ext-apps/server";
import * as z from "zod";
import type { InformationalGraph } from "@infrascan/informational-serializer";
import type { GraphStore } from "../store";
import {
  GraphTranslationSchema,
  NameSchema,
  type GraphTranslation,
} from "../translations";
import { recordRendered, type UpdateViews, type ViewStore } from "../views";
import type { ResolveState } from "./state";
import {
  environmentInput,
  findView,
  latestSnapshot,
  textResult,
  translatedWithEffect,
} from "./view-tools";

/** The app's page, as MCP Apps hosts fetch it. */
export const VIEW_APP_URI = "ui://infrascan/view.html";

/**
 * Marks a resource as an MCP App, for hosts that render them: ext-apps'
 * RESOURCE_MIME_TYPE, text/html;profile=mcp-app.
 */
export const VIEW_APP_MIME_TYPE = RESOURCE_MIME_TYPE;

/**
 * Whether a client draws the view app, from the capabilities it sent at
 * initialize: it must advertise the MCP Apps extension
 * (io.modelcontextprotocol/ui, ext-apps' EXTENSION_ID) with the app's MIME
 * type among its mimeTypes. A client that does not, such as one that
 * predates MCP Apps, is not offered show_view, as nothing would be drawn.
 */
export function clientDrawsViewApp(
  capabilities: ClientCapabilities | undefined,
): boolean {
  // The SDK checks only that the extension's settings are an object, so
  // mimeTypes may be anything: a string's includes would match a substring.
  const mimeTypes: unknown = getUiCapability(capabilities)?.mimeTypes;
  return Array.isArray(mimeTypes) && mimeTypes.includes(RESOURCE_MIME_TYPE);
}

/**
 * Where the app's page comes from. `html` is asked each time a host reads
 * the page, so it can read a file, and is the whole page: an MCP App loads
 * nothing else. `infrascan mcp` gives the page built by
 * @infrascan/mcp-view-app.
 */
export interface ViewApp {
  html: () => string | Promise<string>;
}

/**
 * Added to the server instructions when the server shows views in an app
 * (createInfrascanMcpServer's `app` option).
 */
export const VIEW_APP_INSTRUCTIONS = `When the user wants to see their infrastructure, or a view of it, call show_view: it draws the graph in the conversation, and the user can click a node to remove it from the view, collapse the nodes like it or expand a collapsed node, hide resources connected to nothing, undo, and save the result as a view. The app tells you the translations the user has arrived at and the node they have selected. When the user asks in words for a change to what they are looking at, such as "collapse the queues too" or "drop that one", call show_view again with the full list of translations, theirs with the change, which draws the changed graph; do not save it until they ask.`;

const shownTranslations = z
  .array(GraphTranslationSchema)
  .max(20)
  .optional()
  .describe(
    'Translations to see the snapshot through, applied in order, e.g. [{ "type": "reduce", "rule": { "id": "pr-previews", "service": "lambda", "glob": "arn:aws:lambda:*:*:function:pr-*" } }, { "type": "hide-isolated" }]. With a saved view\'s name they replace its own, so pass its full list with the change. Omit them and the view to show the whole snapshot.',
  );

const shownInput = {
  environment: environmentInput,
  view: NameSchema.optional().describe(
    "A saved view of the environment to show, e.g. no-pr-previews, from list_graphs.",
  ),
  translations: shownTranslations,
};

/** A node as the app draws it. */
export interface ShownNode {
  id: string;
  parent?: string;
  label?: string;
  /** Chooses the node's icon and colours, e.g. AWS-Lambda-Function. */
  type?: string;
  data: {
    /** The value a reduce rule's service takes to collapse nodes like this one. */
    category?: string;
    /** For a node a reduce rule collapsed others into: the rule, and how many it holds. */
    rule?: string;
    count?: number;
  };
}

export interface ShownEdge {
  id?: string;
  source: string;
  target: string;
  label?: string;
}

const COUNT_SUFFIX = "::count";

/**
 * The graph as the app draws it: the resources (not the informational nodes
 * such as security groups, which the drawn graph has never held), each under
 * its parent or else its region and account, with the edges between them.
 * It carries only what the app draws and acts on, not each node's state.
 */
export function shownGraph(graph: InformationalGraph): {
  nodes: ShownNode[];
  edges: ShownEdge[];
} {
  const nodes = graph.nodes
    .filter((node) => node.$graph.nodeClass === "visual")
    .map((node): ShownNode => {
      const region = node.location?.code;
      const account = node.tenant?.tenantId;
      const fallback =
        region != null && account != null ? `${account}-${region}` : account;
      const collapsed = node.tags?.find((tag) =>
        tag.key?.endsWith(COUNT_SUFFIX),
      );
      const name = node.resource.name ?? node.$graph.label;
      // An account is its own tenant, and is not put inside itself.
      const parent = node.$graph.parent ?? fallback;
      return {
        id: node.resource.id,
        ...(parent == null || parent === node.resource.id ? {} : { parent }),
        // A collapsed node says how many it holds.
        label:
          collapsed == null ? name : `${name} (${Number(collapsed.value)})`,
        type: node.$graph.nodeType,
        data: {
          category: node.resource.category,
          ...(collapsed?.key == null
            ? {}
            : {
                rule: collapsed.key.slice(0, -COUNT_SUFFIX.length),
                count: Number(collapsed.value),
              }),
        },
      };
    });
  const ids = new Set(nodes.map((node) => node.id));
  const edges = graph.edges
    .filter((edge) => ids.has(edge.source) && ids.has(edge.target))
    .map(
      (edge): ShownEdge => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        ...(edge.name == null ? {} : { label: edge.name }),
      }),
    );
  return { nodes, edges };
}

/** What registerViewApp registered, to offer or withdraw it. */
export interface RegisteredViewApp {
  page: RegisteredResource;
  showView: RegisteredTool;
  loadViewGraph: RegisteredTool;
}

/**
 * Registers the view app: its page, show_view, which a model calls to show
 * a graph in the conversation, and load_view_graph, which the app calls for
 * the graph to draw. Register preview_view, fork_view and overwrite_view
 * too (registerPreviewView, registerSaveViews): the app saves with them.
 *
 * Offer it only to clients that draw MCP Apps (clientDrawsViewApp): disable
 * what it returns for any other. createInfrascanMcpServer does this for each
 * client at initialize.
 */
export function registerViewApp(
  server: McpServer,
  store: GraphStore,
  resolveState: ResolveState,
  views: Pick<ViewStore, "read">,
  update: UpdateViews,
  app: ViewApp,
): RegisteredViewApp {
  // Listed with the MCP App MIME type, which registerAppResource adds.
  const page = registerAppResource(
    server,
    "infrascan-view-app",
    VIEW_APP_URI,
    {
      title: "Infrascan view",
      description:
        "Draws an Infrascan graph in the conversation, and lets the user shape and save a view of it.",
    },
    async () => ({
      contents: [
        {
          uri: VIEW_APP_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: await app.html(),
          // The page loads nothing from the network, so it asks for no
          // content security policy beyond the host's default.
          _meta: { ui: { prefersBorder: true } },
        },
      ],
    }),
  );

  /** Builds what a call asks to see, over the environment's latest snapshot. */
  async function build(
    environment: string,
    view: string | undefined,
    translations: GraphTranslation[] | undefined,
  ) {
    const snapshot = await latestSnapshot(store, environment);
    const saved =
      view == null
        ? undefined
        : await findView(views, snapshot.environment, view);
    const tried = translations ?? saved?.translations ?? [];
    const { graph: before } = await resolveState({
      type: "snapshot",
      id: snapshot.id,
    });
    const { graph, effect } = await translatedWithEffect(before, tried);
    if (saved != null && translations == null) {
      await update(snapshot.environment, (stored) =>
        recordRendered(stored, saved.name, saved.version, snapshot.id),
      );
    }
    return {
      graph,
      report: {
        environment: snapshot.environment,
        snapshot: snapshot.id,
        ...(saved == null
          ? {}
          : {
              view: {
                name: saved.name,
                description: saved.description,
                version: saved.version,
              },
            }),
        translations: tried,
        ...effect,
      },
    };
  }

  // Both tools may record a saved view's lastRendered, as preview_view does,
  // and change nothing else.
  const annotations = {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };

  // registerAppTool adds the key hosts read that predate _meta.ui,
  // "ui/resourceUri", to each tool.
  const showView = registerAppTool(
    server,
    "show_view",
    {
      title: "Show a graph to the user (writes view metadata only)",
      description:
        "Draws an environment's latest snapshot in the conversation as an interactive graph: whole, through a saved view, or through translations you give, such as collapsing noisy resources. Use it when the user wants to see their infrastructure or a view of it, and call it again with the full changed list of translations each time they ask for a change to what they see. In the graph the user can search, select a node to see what it connects to, remove it, collapse the nodes like it, hide resources connected to nothing, undo, and save the result as a view; the app reports the translations they arrive at. It saves nothing itself. Responds with the same report as preview_view: the snapshot, the view (when named), the translations, node and edge counts before and after, one effect per translation and warnings. Its only write: showing a saved view as it is records the snapshot it was built over in the view's lastRendered, a metadata-only change to Infrascan's own store that never touches cloud resources.",
      inputSchema: shownInput,
      annotations,
      _meta: { ui: { resourceUri: VIEW_APP_URI } },
    },
    async ({ environment, view, translations }) => {
      const { report } = await build(environment, view, translations);
      return textResult({
        ...report,
        shown:
          "Drawn for the user as an interactive graph. They can change it by clicking; the app reports the translations they arrive at.",
      });
    },
  );

  const loadViewGraph = registerAppTool(
    server,
    "load_view_graph",
    {
      title: "Load the graph the view app draws",
      description:
        "Used by the Infrascan view app, not by a model: responds with the nodes and edges show_view draws for the same arguments, and its report. To show a graph to the user, call show_view; to read one, use the query tools.",
      inputSchema: shownInput,
      annotations,
      _meta: { ui: { resourceUri: VIEW_APP_URI, visibility: ["app"] } },
    },
    async ({ environment, view, translations }) => {
      const { graph, report } = await build(environment, view, translations);
      return textResult({ ...report, graph: shownGraph(graph) });
    },
  );

  return { page, showView, loadViewGraph };
}
