# @infrascan/mcp-tools

[Model Context Protocol](https://modelcontextprotocol.io) tools that let a model query an infrastructure graph produced by Infrascan: find resources by name, DNS name, IP address or CIDR block, walk their relationships, and inspect VPC networking.

The tools are read-only and work in memory over one graph. They make no network or cloud API calls.

## The graph

The tools read the informational graph, `{ nodes, edges }`, produced by `@infrascan/informational-serializer`. The CLI writes it with `infrascan quickstart` or `infrascan graph --serializer informational`.

The current scanners cover AWS, so some tools take AWS identifiers (account ids, regions, availability zones, VPC resource ids).

## Usage

Build the state once, then create a server and attach any MCP transport (stdio, in-memory, streamable HTTP):

```ts
import { buildScanState, createInfrascanMcpServer } from "@infrascan/mcp-tools";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const server = createInfrascanMcpServer(buildScanState(graph));
await server.connect(new StdioServerTransport());
```

To offer the tools on your own `McpServer`, next to its own tools, call `registerTools` instead:

```ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { buildScanState, registerTools } from "@infrascan/mcp-tools";

const server = new McpServer({ name: "my-server", version: "1.0.0" });
registerTools(server, buildScanState(graph));
```

`@modelcontextprotocol/sdk` and `zod` are peer dependencies, so the server you create and the tools share one copy of each.

## Tools

| Tool                        | Returns                                                                                                                                                                                                                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `search_nodes`              | Paged summaries (id, name, type, category) of the nodes matching every filter given: name, DNS name, region, availability zone, account, category, IP address or CIDR block, security group, load balancer, subnet. Names, DNS names and load balancers match exactly, by glob or by regex. |
| `get_nodes`                 | Full nodes for up to 20 exact ids: resource ids (usually ARNs) or VPC resources' short ids.                                                                                                                                                                                                 |
| `get_available_categories`  | The categories present in the graph.                                                                                                                                                                                                                                                        |
| `get_neighbouring_node_ids` | Ids of nodes related to a node, up to depth 5, across permission, network and structural edges.                                                                                                                                                                                             |
| `list_vpc_resources`        | Paged ids of the networking resources in a VPC, by kind, with per-kind counts.                                                                                                                                                                                                              |

Paged tools take `limit` and `cursor` and respond with `{ items, total, nextCursor }`; call again with `nextCursor` until it is absent.

## License

[MPL-2.0](./LICENSE)
