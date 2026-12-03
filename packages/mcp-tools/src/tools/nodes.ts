import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import type { ScanState } from "./state";

/** The most ids one call can ask for: a full node can run to several kB. */
export const MAX_IDS = 20;

function textResult(text: string) {
  return { content: [{ type: "text" as const, text }] };
}

/**
 * get_nodes: the detail half of the summary/detail split. Every other tool
 * returns ids or summaries; this returns the full node for the ids chosen.
 */
export function registerGetNodes(server: McpServer, state: ScanState) {
  server.registerTool(
    "get_nodes",
    {
      description: `Returns the full node for each requested id, with every component recorded for the resource (e.g. network, securityGroups, lambda, routeTable). Use it for detail on ids returned by the other tools. Ids are exact resource ids (usually ARNs). Responds with { nodes, notFound }, where notFound lists the requested ids that matched nothing.`,
      inputSchema: {
        ids: z
          .array(z.string().min(1))
          .min(1)
          .max(MAX_IDS)
          .describe(
            `Up to ${MAX_IDS} ids e.g. ["arn:aws:lambda:us-east-1:123456789012:function:api", "sg-0123456789abcdef0"]`,
          ),
      },
      annotations: { readOnlyHint: true },
    },
    ({ ids }) => {
      const requested = [...new Set(ids.map((id) => id.trim()))];
      const wanted = new Set(requested);
      const found = new Set<string>();
      const nodes = state.graph.nodes.filter((node) => {
        if (!wanted.has(node.resource.id)) return false;
        found.add(node.resource.id);
        return true;
      });

      if (nodes.length === 0) {
        return textResult(
          `No nodes found for ${requested.join(
            ", ",
          )}. Ids are exact: pass a resource id (usually an ARN).`,
        );
      }
      const notFound = requested.filter((id) => !found.has(id));
      return textResult(
        JSON.stringify(notFound.length > 0 ? { nodes, notFound } : { nodes }),
      );
    },
  );
}
