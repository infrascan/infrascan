import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import type { ResolveState, ScanState } from "./state";
import { graphInput } from "./graph-input";
import { READ_ONLY_ANNOTATIONS } from "./annotations";
import { VPC_NODE_TYPES } from "./vpc";

/** The most ids one call can ask for: a full node can run to several kB. */
export const MAX_IDS = 20;

/**
 * Where in graph order the nodes requestable by each id are. A node can be
 * requested by its resource id (usually an ARN), and for VPC resources the
 * short AWS id in its label (e.g. `subnet-…`), which is what
 * list_vpc_resources returns. Other nodes' labels are names, so they are not
 * matched; that is a search, not a lookup.
 */
function indexRequestableIds(state: ScanState): Map<string, number[]> {
  const positions = new Map<string, number[]>();
  const add = (id: string, position: number) => {
    const known = positions.get(id);
    if (known == null) positions.set(id, [position]);
    else known.push(position);
  };
  state.graph.nodes.forEach((node, position) => {
    add(node.resource.id, position);
    const { nodeType, label } = node.$graph;
    if (VPC_NODE_TYPES.has(nodeType) && label !== node.resource.id) {
      add(label, position);
    }
  });
  return positions;
}

/** Each graph's index, built by the first call that reads the graph. */
const requestableIds = new WeakMap<ScanState, Map<string, number[]>>();

function requestableIdsOf(state: ScanState): Map<string, number[]> {
  let positions = requestableIds.get(state);
  if (positions == null) {
    positions = indexRequestableIds(state);
    requestableIds.set(state, positions);
  }
  return positions;
}

function textResult(text: string) {
  return { content: [{ type: "text" as const, text }] };
}

/**
 * get_infrastructure_entities: the detail half of the summary/detail split. Every other tool
 * returns ids or summaries; this returns the full node for the ids chosen.
 */
export function registerGetInfrastructureEntities(
  server: McpServer,
  resolveState: ResolveState,
) {
  server.registerTool(
    "get_infrastructure_entities",
    {
      title: "Get infrastructure resource details",
      description: `Returns the full scanned configuration of cloud resources by id: each node holds every component recorded for the resource (e.g. network, securityGroups, lambda, routeTable). Use it for detail on ids returned by the other tools. Ids are exact: a resource id (usually an ARN), or for VPC resources their short AWS id (e.g. subnet-…, sg-…, rtb-…) as returned by list_vpc_resources. Responds with { nodes, notFound }, where notFound lists the requested ids that matched nothing.`,
      inputSchema: {
        ids: z
          .array(z.string().min(1))
          .min(1)
          .max(MAX_IDS)
          .describe(
            `Up to ${MAX_IDS} ids e.g. ["arn:aws:lambda:us-east-1:123456789012:function:api", "sg-0123456789abcdef0"]`,
          ),
        ...graphInput,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ ids, graph }) => {
      const state = await resolveState(graph);
      const requested = [...new Set(ids.map((id) => id.trim()))];
      const positions = requestableIdsOf(state);
      const found = new Set<number>();
      const notFound: string[] = [];
      for (const id of requested) {
        const at = positions.get(id);
        if (at == null) notFound.push(id);
        else at.forEach((position) => found.add(position));
      }
      // In graph order, whatever order the ids were given in.
      const nodes = [...found]
        .sort((a, b) => a - b)
        .map((position) => state.graph.nodes[position]);

      if (nodes.length === 0) {
        return textResult(
          `No nodes found for ${requested.join(
            ", ",
          )}. Ids are exact: pass a resource id (usually an ARN) or a VPC resource's short id from list_vpc_resources.`,
        );
      }
      return textResult(
        JSON.stringify(notFound.length > 0 ? { nodes, notFound } : { nodes }),
      );
    },
  );
}
