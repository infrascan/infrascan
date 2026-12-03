import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import { Node, Readable } from "@infrascan/shared-types";
import type { ScanState } from "./state";

function registerGetNeighbouringNodes(server: McpServer, fixture: ScanState) {
  server.registerTool(
    "get_neighbouring_node_ids",
    {
      description:
        "Returns the IDs of the nodes neighbouring the provided node up to a given depth. This tool should be used to identify Nodes that have a relationship with each other. Relationships can be permission based (permitted access via IAM), network based (e.g. a load balancer target group), or structural (e.g. a trigger for a serverless function). For example, the relationship between a service and a load balancer, a resource and its logging group etc. Responds with { ids }, which includes the requested node; pass them to get_nodes for detail.",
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
      },
      annotations: { readOnlyHint: true },
    },
    ({ id, depth }) => {
      const requestedNode = fixture.deserializedGraph.getNode(id);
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
            if (!reached.has(neighbour.$graph.id)) {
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

function registerGetAvailableCategories(server: McpServer, fixture: ScanState) {
  server.registerTool(
    "get_available_categories",
    {
      description:
        "Returns the categories of the nodes in the graph, for the category filter on search_nodes. Responds with { categories }.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    () => {
      const categories = new Set(
        fixture.graph.nodes.map((node) => node.resource.category),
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

export function registerGraphFilters(server: McpServer, fixture: ScanState) {
  registerGetNeighbouringNodes(server, fixture);
  registerGetAvailableCategories(server, fixture);
}
