import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import type { Node } from "@infrascan/informational-serializer";
import type { StateProvider } from "../providers/types";
import { environmentInput } from "./environment";
import { READ_ONLY_ANNOTATIONS } from "./annotations";
import { VPC_NODE_TYPES } from "./vpc";

/** The most ids one call can ask for: a full node can run to several kB. */
export const MAX_IDS = 20;

/**
 * The ids a node can be requested by: its resource id (usually an ARN), and
 * for VPC resources the short AWS id in its label (e.g. `subnet-…`), which is
 * what list_vpc_resources returns. Other nodes' labels are names, so they are
 * not matched; that is a search, not a lookup.
 */
function requestableIds(node: Node): string[] {
  return VPC_NODE_TYPES.has(node.$graph.nodeType)
    ? [node.resource.id, node.$graph.label]
    : [node.resource.id];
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
  provider: StateProvider,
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
        ...environmentInput,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ ids, environment }) => {
      const state = await provider.getState(environment);
      const requested = [...new Set(ids.map((id) => id.trim()))];
      const wanted = new Set(requested);
      const found = new Set<string>();
      const nodes = state.graph.nodes.filter((node) => {
        const matches = requestableIds(node).filter((id) => wanted.has(id));
        matches.forEach((id) => found.add(id));
        return matches.length > 0;
      });

      if (nodes.length === 0) {
        return textResult(
          `No nodes found for ${requested.join(
            ", ",
          )}. Ids are exact: pass a resource id (usually an ARN) or a VPC resource's short id from list_vpc_resources.`,
        );
      }
      const notFound = requested.filter((id) => !found.has(id));
      return textResult(
        JSON.stringify(notFound.length > 0 ? { nodes, notFound } : { nodes }),
      );
    },
  );
}
