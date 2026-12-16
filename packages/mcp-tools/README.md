# @infrascan/mcp-tools

[Model Context Protocol](https://modelcontextprotocol.io) tools that let a model query an infrastructure graph produced by Infrascan: find resources by name, DNS name, IP address or CIDR block, walk their relationships, and inspect VPC networking.

The tools are read-only and work in memory. They make no network or cloud API calls.

## The graph

The tools read the informational graph, `{ nodes, edges }`, produced by `@infrascan/informational-serializer`. The CLI writes it with `infrascan quickstart` or `infrascan graph --serializer informational`.

The current scanners cover AWS, so some tools take AWS identifiers (account ids, regions, availability zones, VPC resource ids).

## Graph stores

The server reads graphs from a `GraphStore`: a set of immutable snapshots, each one scan of an environment such as `prod` or `staging`.

```ts
interface GraphStore {
  list(): Promise<GraphRef[]>;
  get(id: string): Promise<InformationalGraph | undefined>;
}

// A snapshot's manifest
interface GraphRef {
  id: string; // "<environment>-YYYYMMDDHHMMSS", the scan's start time in UTC
  environment: string;
  startedAt: string; // ISO 8601, UTC
  completedAt: string; // ISO 8601, UTC
  scans: ScanMetadata[]; // accounts and regions scanned
  // set on views, see below
  view?: {
    name: string;
    version: number; // counts the view's changes
    description: string;
    snapshot: string;
  };
}
```

A snapshot id must name contents that never change: a new scan makes a new id. The server asks the store on every call, so snapshots stored after the server started are served without restarting it. It builds each graph's state once and keeps it by id while the graph is among the 16 last read (`createStateResolver(store, { maxStates })` sets the number), so a server that runs for days does not keep every snapshot and view it ever read. A state indexes the graph `get` returned and copies none of it, so treat that graph as read-only. `get` receives ids from the model, so a store validates an id before building a path or key from it.

### Views

A view is a named list of [translations](#translations) that an environment's latest snapshot is seen through, e.g. with noisy resources collapsed. Give the server a `ViewStore`, whose `read(environment)` returns the environment's views and `write(environment, views)` replaces them, to serve them and let the model write them:

```ts
import { createInfrascanMcpServer, type ViewStore } from "@infrascan/mcp-tools";

const views: ViewStore = {
  read: async (environment) => [
    {
      name: "no-pr-previews",
      description: "prod without per-PR preview stacks",
      version: 1,
      translations: [
        {
          type: "reduce",
          rule: {
            id: "pr-previews",
            service: "lambda",
            glob: "arn:aws:lambda:*:*:function:pr-*",
          },
        },
      ],
    },
  ],
  write: async (environment, views) => {
    // Persist the environment's views, e.g. to a file or a database.
  },
};
const server = createInfrascanMcpServer(store, { views });
```

A view keeps no history: its `version` counts its changes, and is raised with each one. `ViewSchema` (zod) validates a view as it is stored. Each view is listed after its snapshot as a graph of its own, with the id `<snapshot id>~<name>@v<version>`, e.g. `prod-20261205143012~no-pr-previews@v1`, and a `view` field describing it. A new version or a new snapshot gives the view a new id, as graph ids must name contents that never change, and snapshot ids must not contain `~`. Tools read a view by name, `{ type: "view", environment, name }`, which follows it to its latest id, or pin one build by its id (see [the graph argument](#the-graph-argument)). An error loading views reaches the model as a tool error, so it can fix the views it wrote.

With views, the server also offers `preview_view`, which tries translations on the latest snapshot of the environment it is given without saving them, or shows a saved view's translations. It reports node and edge counts before and after, the nodes each rule collapsed into, and a warning for each rule that collapsed nothing, so the model can iterate on a view the user describes. To serve views on your own `McpServer`, wrap the store with `withViews(store, views)` and call `registerPreviewView(server, viewed, createStateResolver(viewed), views)`.

Two tools then save it, so that the user decides whether a change keeps the old view: views keep no history. `fork_view` saves a new view, under a name no view has yet, and changes no saved view: use it for a brand-new view, or to keep a view and save a change beside it. `overwrite_view` replaces the saved view with that name, at its next version: what it replaced is gone. Both refuse a name that does not suit them before building anything, then build the view over the latest snapshot before saving, so a view that cannot be built is not saved, and save one view at a time, so two saves at once do not lose either's change. Both respond with `graph`, `{ type: "view", environment, name }`, which reads the view by name and stays the same as it changes, and `pinned`, `{ type: "pinned_view", id }`, which reads only the build just saved. They write only the view's definition, never cloud resources, so they are low risk: their titles and descriptions say so, both are annotated as reaching no outside system (`openWorldHint: false`), and only `overwrite_view` as destructive (`destructiveHint: true`). The server's instructions gain `VIEW_INSTRUCTIONS`, which tell the model to write a view when the user describes how they want to see their infrastructure, and to ask whether to replace or keep a view when changing it.

A view records the last snapshot it was built over without an error, and at which version, in its `lastRendered`: `fork_view` and `overwrite_view` record it, and so does `preview_view` when it previews a saved view as it is. If a view cannot be built over a new snapshot, the error says when it last was, so the model can fix it. Reading a view through the query tools writes nothing, so they stay read-only. `preview_view` is annotated as writing (`readOnlyHint: false`), but only `lastRendered`: not destructive, idempotent and reaching no outside system. Their titles and descriptions say they write view metadata only. The server's instructions gain `VIEW_INSTRUCTIONS`, which tell the model to write a view when the user describes how they want to see their infrastructure, and to ask whether to fork or overwrite when changing one.

To serve views on your own `McpServer`, wrap the store with `viewed = withViews(store, views)` and make one `update = serialisedUpdates(views)`, which runs view writes one at a time. Then call `registerPreviewView(server, viewed, resolveState, views, update)` and `registerSaveViews(server, viewed, resolveState, update)`, with `resolveState = createStateResolver(viewed)`, and add `VIEW_INSTRUCTIONS` to your instructions.

## Usage

Create a server over a store, then attach any MCP transport (stdio, in-memory, streamable HTTP):

```ts
import { createInfrascanMcpServer } from "@infrascan/mcp-tools";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const server = createInfrascanMcpServer(store);
await server.connect(new StdioServerTransport());
```

The server sends [instructions](https://modelcontextprotocol.io/specification/latest/basic/lifecycle#initialization) that clients such as Claude Code put in the model's context. They say what the graphs are (the user's own cloud infrastructure, as point-in-time scans), to call `list_graphs` first, and which kinds of question to answer with the tools, so a model uses them without the user naming Infrascan. They are fixed text, because a client reads them only once: each graph's accounts and regions come from `list_graphs`.

To offer the tools on your own `McpServer`, next to its own tools, register them yourself:

```ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  SERVER_INSTRUCTIONS,
  createStateResolver,
  registerListGraphs,
  registerTools,
} from "@infrascan/mcp-tools";

const server = new McpServer(
  { name: "my-server", version: "1.0.0" },
  { instructions: SERVER_INSTRUCTIONS },
);
registerListGraphs(server, store);
registerTools(server, createStateResolver(store));
```

The query tools never see the store: `registerTools` takes a `ResolveState`, `(graph: GraphSelector) => Promise<ScanState>`, and `createStateResolver` builds the caching one for a store. A `ScanState` is the graph with its indexes: `nodeMap` by resource id, `nodesByType`, and `neighbours`, the ids each node shares an edge with. Tools carry no server instructions, so pass `SERVER_INSTRUCTIONS` in your server's own instructions, joined with any of your own.

`@modelcontextprotocol/sdk` and `zod` are peer dependencies, so the server you create and the tools share one copy of each.

### The view app

Give the server the page of an [MCP App](https://github.com/modelcontextprotocol/ext-apps) as well as a `ViewStore`, and it offers `show_view`, which draws a graph in the conversation, to clients that support MCP Apps. A client says so at initialize, under the `io.modelcontextprotocol/ui` extension of its capabilities, with the MIME type `text/html;profile=mcp-app`; any other client is offered neither `show_view`, `load_view_graph`, the app's page nor its instructions. The server reads this from each client as it initializes, so give each session its own server. [`@infrascan/mcp-view-app`](../mcp-view-app) builds the page:

```ts
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const server = createInfrascanMcpServer(store, {
  views,
  app: {
    html: () =>
      readFile(require.resolve("@infrascan/mcp-view-app/app.html"), "utf8"),
  },
});
```

In the drawn graph the user clicks a node to remove it, collapse the nodes like it or expand a collapsed node, hides resources connected to nothing, undoes changes, and saves the result with `fork_view` or `overwrite_view`. The app tells the model the translations the user has arrived at and the node they have selected, so a request in words ("collapse the queues too") is answered by calling `show_view` again with the changed translations.

To offer the app on your own server, `registerViewApp` returns the page and both tools it registers: disable them for a client that `clientDrawsViewApp(capabilities)` says does not draw the app.

`registerViewApp` registers the app on your own server, and `VIEW_APP_INSTRUCTIONS` is the text to add to its instructions.

## Tools

| Tool                          | Returns                                                                                                                                                                                                                                                                                              |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_graphs`                 | The environments in the store, each with its latest snapshot's id, and the snapshots: id, environment, scan start and completion times, and the accounts and regions scanned, grouped by environment with the latest first.                                                                          |
| `search_infrastructure`       | Paged summaries (id, name, type, category) of the nodes matching every filter given: id, name, DNS name, region, availability zone, account, category, IP address or CIDR block, security group, load balancer, subnet. Ids, names, DNS names and load balancers match exactly, by glob or by regex. |
| `get_infrastructure_entities` | Full nodes for up to 20 exact ids: resource ids (usually ARNs) or VPC resources' short ids.                                                                                                                                                                                                          |
| `summarise_infrastructure`    | A summary of the graph by category: how many resources each category holds, and how many of those are connected to nothing (what `hide-isolated` would remove), largest first.                                                                                                                       |
| `get_neighbouring_node_ids`   | Ids of nodes related to a node, up to depth 5, across permission, network and structural edges.                                                                                                                                                                                                      |
| `list_vpc_resources`          | Paged ids of the networking resources in a VPC, by kind, with per-kind counts.                                                                                                                                                                                                                       |
| `preview_view`                | With [views](#views) only: the effect of translations on an environment's latest snapshot, or a saved view's translations, saving nothing.                                                                                                                                                           |
| `fork_view`                   | With [views](#views) only: saves a new view of an environment's latest snapshot, changing no saved view, and returns the `graph` argument that reads it. Writes only view metadata.                                                                                                                  |
| `overwrite_view`              | With [views](#views) only: replaces a saved view, at its next version, and returns the `graph` argument that reads it. Writes only view metadata.                                                                                                                                                    |
| `show_view`                   | With [the view app](#the-view-app) only: draws an environment's latest snapshot in the conversation, whole, through a saved view or through translations, and returns the same report as `preview_view`.                                                                                             |
| `load_view_graph`             | With [the view app](#the-view-app) only, and for the app, not the model: the nodes and edges `show_view` draws for the same arguments.                                                                                                                                                               |

### The graph argument

Every query tool takes a required `graph` argument, whose `type` says what kind of graph it names, so the server never works it out from an id:

| `graph`                                                                | Reads                                                                                                                              |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `{ type: "snapshot", id: "prod-20261205143012" }`                      | One scan. It never changes.                                                                                                        |
| `{ type: "view", environment: "prod", name: "no-pr-previews" }`        | A saved view at its latest version over the environment's latest snapshot, so it keeps working as the view and scans change.       |
| `{ type: "pinned_view", id: "prod-20261205143012~no-pr-previews@v2" }` | One build of a view. It always shows that build, but can stop resolving once the view changes or the environment is scanned again. |

The values come from `list_graphs`, and a mismatched type, such as a view's id passed as a snapshot, is refused. To compare two graphs, call the same tool with each. `GraphSelectorSchema` (zod) validates the argument. The view tools instead take a required `environment`, one of those `list_graphs` returns, and use its latest snapshot, so the model always says which environment a view is for.

Paged tools take `limit` and `cursor` and respond with `{ items, total, nextCursor }`; call again with `nextCursor` until it is absent.

## Translations

`applyTranslations(graph, translations)` returns an informational graph with translations applied in order, each to the result of the ones before it. The given graph is left as it is. No node is copied: the graph returned holds the same node objects for the nodes no translation took out, so a view costs little memory beside its snapshot. Treat both graphs as read-only.

There is one kind of translation so far, `reduce`, named after the node reducer it runs. It collapses the nodes an `@infrascan/node-reducer-plugin` rule matches into one node per parent, which keeps their edges:

```ts
import { applyTranslations } from "@infrascan/mcp-tools";

const quieter = await applyTranslations(graph, [
  {
    type: "reduce",
    rule: {
      id: "pr-previews",
      service: "lambda",
      glob: "arn:aws:lambda:*:*:function:pr-*",
    },
  },
]);
```

A rule matches nodes of its `service` (their category) by id, by glob or by regex. A glob `*` does not match across a `/`, so give each `/`-separated part of an ARN its own pattern, or use a regex. The `id` filter on `search_infrastructure` matches ids the same way, so it shows which nodes a rule would collapse.

## License

[MPL-2.0](./LICENSE)
