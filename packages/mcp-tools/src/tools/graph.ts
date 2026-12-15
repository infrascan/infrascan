import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import type { ResolveState, ScanState } from "./state";
import { isolatedNodes } from "../isolated";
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
      if (!state.neighbours.has(id)) {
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
      const reached = new Set<string>([id]);
      let frontier = [id];
      for (let level = 0; level < depth && frontier.length > 0; level += 1) {
        const next: string[] = [];
        for (const node of frontier) {
          for (const neighbour of state.neighbours.get(node) ?? []) {
            const alreadyReached = reached.has(neighbour);
            if (!alreadyReached) {
              reached.add(neighbour);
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

/** One category's line in the summary: its nodes, and how many of them are isolated. */
interface CategorySummary {
  category: string;
  count: number;
  isolated: number;
}

/**
 * Counts a graph's nodes by category, with how many of each are isolated:
 * the nodes hide-isolated would remove, as isolatedNodes finds them over the
 * state's edges. Largest category first, then by name.
 */
function summariseCategories(state: ScanState): CategorySummary[] {
  const byId = new Map(state.graph.nodes.map((node) => [node.$graph.id, node]));
  const isolated = new Set(
    isolatedNodes(
      state.graph.nodes,
      (node) =>
        node.$graph.parent == null ? undefined : byId.get(node.$graph.parent),
      (node) => (state.neighbours.get(node.$graph.id)?.length ?? 0) > 0,
    ),
  );
  const summaries = new Map<string, CategorySummary>();
  for (const node of state.graph.nodes) {
    const { category } = node.resource;
    let summary = summaries.get(category);
    if (summary == null) {
      summary = { category, count: 0, isolated: 0 };
      summaries.set(category, summary);
    }
    summary.count += 1;
    if (isolated.has(node)) summary.isolated += 1;
  }
  return [...summaries.values()].sort(
    (a, b) => b.count - a.count || a.category.localeCompare(b.category),
  );
}

function registerSummariseInfrastructure(
  server: McpServer,
  resolveState: ResolveState,
) {
  server.registerTool(
    "summarise_infrastructure",
    {
      title: "Summarise infrastructure resources by category",
      description:
        "Summarises a graph by resource category (e.g. lambda, ecs, s3): how many resources each category holds, and how many of those are isolated, connected to nothing (no edges, and no children left once their own isolated children are set aside). Use it for the values of search_infrastructure's category filter, and as the first call when the user asks what makes a graph noisy or wants a view: a category with many resources is a candidate to collapse with a reduce rule, and isolated counts are what a hide-isolated translation would remove. On a view, it summarises what the view leaves. Responds with { nodes, isolated, categories: [{ category, count, isolated }] }, largest category first.",
      inputSchema: { ...graphInput },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ graph }) => {
      const state = await resolveState(graph);
      const categories = summariseCategories(state);

      if (categories.length === 0) {
        return {
          content: [{ type: "text", text: "No categories found." }],
        };
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              nodes: state.graph.nodes.length,
              isolated: categories.reduce((sum, c) => sum + c.isolated, 0),
              categories,
            }),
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
  registerSummariseInfrastructure(server, resolveState);
}
