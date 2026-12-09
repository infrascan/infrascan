import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import { Node, Readable } from "@infrascan/shared-types";
import type { ResolveState } from "./state";
import { graphInput } from "./graph-input";
import { READ_ONLY_ANNOTATIONS } from "./annotations";

function registerGetNeighbouringNodes(
  server: McpServer,
  resolveState: ResolveState,
) {
  server.registerTool(
    "get_neighbouring_node_ids",
    {
      title: "Get related infrastructure resources",
      description:
        "Returns the ids of the cloud resources related to a resource, up to a given depth. Use it to find what a resource can access or is accessed by, what it depends on, or what a change to it would affect. Relationships can be permission based (permitted access via IAM), network based (e.g. a load balancer target group), or structural (e.g. a trigger for a serverless function). For example, the relationship between a service and a load balancer, a resource and its logging group etc. Responds with { ids }, which includes the requested node; pass them to get_infrastructure_entities for detail.",
      inputSchema: {
        id: z
          .string()
          .min(1)
          .max(2048)
          .describe(
            "The central node in the graph to orient around. This function will only return this node's neighbours",
          ),
        depth: z
          .number()
          .int()
          .min(1)
          .max(5)
          .describe(
            "The graph depth to traverse. 1 will return the direct neighbours, 2 will return the neighbours of neighbours etc. Max 5",
          ),
        ...graphInput,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ id, depth, graph }) => {
      const state = await resolveState(graph);
      const requestedNode = state.deserializedGraph.getNode(id);
      if (requestedNode == null) {
        return {
          content: [
            { type: "text", text: "No nodes found with the given id." },
          ],
        };
      }

      // Breadth-first, one level per depth step. Each node is expanded at
      // most once: following every edge again from nodes already reached
      // (including back along the edge just walked) grows as
      // degree^depth, which is millions of visits at depth 5 on a busy node.
      const reached = new Set<string>([requestedNode.$graph.id]);
      let frontier: Readable<Node>[] = [requestedNode];
      for (let level = 0; level < depth && frontier.length > 0; level += 1) {
        const next: Readable<Node>[] = [];
        for (const node of frontier) {
          const neighbours = [
            ...Object.values(node.outgoingEdges ?? {}).map((e) => e.target),
            ...Object.values(node.incomingEdges ?? {}).map((e) => e.source),
          ];
          for (const neighbour of neighbours) {
            const alreadyReached = reached.has(neighbour.$graph.id);
            if (!alreadyReached) {
              reached.add(neighbour.$graph.id);
              next.push(neighbour);
            }
          }
        }
        frontier = next;
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ ids: [...reached] }),
          },
        ],
      };
    },
  );
}

function registerGetAvailableCategories(
  server: McpServer,
  resolveState: ResolveState,
) {
  server.registerTool(
    "get_available_categories",
    {
      title: "List infrastructure resource categories",
      description:
        "Returns the categories of the resources in the scanned cloud infrastructure (e.g. compute, storage), for the category filter on search_infrastructure. Responds with { categories }.",
      inputSchema: { ...graphInput },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ graph }) => {
      const state = await resolveState(graph);
      const categories = new Set(
        state.graph.nodes.map((node) => node.resource.category),
      );

      if (categories.size === 0) {
        return {
          content: [{ type: "text", text: "No categories found." }],
        };
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ categories: [...categories] }),
          },
        ],
      };
    },
  );
}

export function registerGraphFilters(
  server: McpServer,
  resolveState: ResolveState,
) {
  registerGetNeighbouringNodes(server, resolveState);
  registerGetAvailableCategories(server, resolveState);
}
