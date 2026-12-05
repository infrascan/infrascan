# @infrascan/mcp-tools

[Model Context Protocol](https://modelcontextprotocol.io) tools that let a model query an infrastructure graph produced by Infrascan: find resources by name, DNS name, IP address or CIDR block, walk their relationships, and inspect VPC networking.

The tools are read-only and work in memory over the graph a state provider supplies. They make no network or cloud API calls.

## The graph

The tools read the informational graph, `{ nodes, edges }`, produced by `@infrascan/informational-serializer`. The CLI writes it with `infrascan quickstart` or `infrascan graph --serializer informational`.

The current scanners cover AWS, so some tools take AWS identifiers (account ids, regions, availability zones, VPC resource ids).

## Usage

Create a server from a state provider, then attach any MCP transport (stdio, in-memory, streamable HTTP):

```ts
import {
  createInfrascanMcpServer,
  StaticStateProvider,
} from "@infrascan/mcp-tools";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const server = await createInfrascanMcpServer(new StaticStateProvider(graph));
await server.connect(new StdioServerTransport());
```

### State providers

The server reads the graph through a `StateProvider`. Every tool call asks the provider for the state, so the provider decides where the graph comes from and when it changes.

A provider serves one or more environments, each its own graph (e.g. production and staging). It has two methods, each of which may return its value or a promise of it:

- `listEnvironments()` returns the environments, each `{ id, name?, description?, isDefault? }`. Mark one as the default.
- `getState(environment?)` returns the state of the environment with that id, or of the default environment when `environment` is undefined.

The model lists the environments with the `list_environments` tool and selects one by passing its id as the `environment` argument of any other tool, which the tool passes to `getState`. The server instructions name the environments when there is more than one.

`StaticStateProvider` serves one graph, already loaded, for the life of the server, as a single default environment (id `default`, or the environment passed as its second argument); `infrascan mcp` uses it with the graph named by `--input`. To serve graphs from elsewhere, implement the interface, building each state with `buildScanState`:

```ts
import {
  buildScanState,
  UnknownEnvironmentError,
  type StateProvider,
} from "@infrascan/mcp-tools";

const environments = ["production", "staging"];

const provider: StateProvider = {
  listEnvironments: () =>
    environments.map((id) => ({ id, isDefault: id === "production" })),
  getState: async (environment = "production") => {
    if (!environments.includes(environment)) {
      throw new UnknownEnvironmentError(environment, environments);
    }
    return buildScanState(await loadGraph(environment));
  },
};
```

Cache the states in your provider if building one on every call is too slow. If `getState` throws, the tool call returns its message to the model as a tool error: throw `UnknownEnvironmentError` for an environment the provider does not serve, and its message names the ones it does.

The server sends [instructions](https://modelcontextprotocol.io/specification/latest/basic/lifecycle#initialization) that clients such as Claude Code put in the model's context. They are built from the provider's environments, and the default environment's state, when the server is created. They say what the graph is (the user's own cloud infrastructure, as a point-in-time scan), which providers, accounts and regions it covers, and which kinds of question to answer with the tools, so a model uses them without the user naming Infrascan.

To offer the tools on your own `McpServer`, next to its own tools, call `registerTools` instead:

```ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  buildServerInstructions,
  registerTools,
  StaticStateProvider,
} from "@infrascan/mcp-tools";

const provider = new StaticStateProvider(graph);
const instructions = buildServerInstructions(
  await provider.getState(),
  await provider.listEnvironments(),
);
const server = new McpServer(
  { name: "my-server", version: "1.0.0" },
  { instructions },
);
registerTools(server, provider);
```

Tools carry no server instructions, so pass `buildServerInstructions(state, environments)` in your server's own instructions, joined with any of your own.

`@modelcontextprotocol/sdk` and `zod` are peer dependencies, so the server you create and the tools share one copy of each.

## Tools

| Tool                          | Returns                                                                                                                                                                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `search_infrastructure`       | Paged summaries (id, name, type, category) of the nodes matching every filter given: name, DNS name, region, availability zone, account, category, IP address or CIDR block, security group, load balancer, subnet. Names, DNS names and load balancers match exactly, by glob or by regex. |
| `get_infrastructure_entities` | Full nodes for up to 20 exact ids: resource ids (usually ARNs) or VPC resources' short ids.                                                                                                                                                                                                 |
| `get_available_categories`    | The categories present in the graph.                                                                                                                                                                                                                                                        |
| `get_neighbouring_node_ids`   | Ids of nodes related to a node, up to depth 5, across permission, network and structural edges.                                                                                                                                                                                             |
| `list_vpc_resources`          | Paged ids of the networking resources in a VPC, by kind, with per-kind counts.                                                                                                                                                                                                              |
| `list_environments`           | The environments the provider serves, and which is the default.                                                                                                                                                                                                                             |

Every tool but `list_environments` takes an optional `environment`, the id of the environment to query; omitted, it queries the default environment.

Paged tools take `limit` and `cursor` and respond with `{ items, total, nextCursor }`; call again with `nextCursor` until it is absent.

## License

[MPL-2.0](./LICENSE)
