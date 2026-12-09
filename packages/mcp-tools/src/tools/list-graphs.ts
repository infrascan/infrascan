import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { GraphRef, GraphStore } from "../store";
import { READ_ONLY_ANNOTATIONS } from "./annotations";

/** By environment, then latest first: an environment's latest snapshot has its largest id. */
function byEnvironmentThenLatest(a: GraphRef, b: GraphRef): number {
  if (a.environment !== b.environment) {
    return a.environment < b.environment ? -1 : 1;
  }
  if (a.id === b.id) return 0;
  return a.id < b.id ? 1 : -1;
}

/**
 * list_graphs: the one tool that reads the store directly. Every other tool
 * takes one of the ids it returns as its `graph` argument.
 */
export function registerListGraphs(server: McpServer, store: GraphStore) {
  server.registerTool(
    "list_graphs",
    {
      title: "List infrastructure graphs",
      description:
        "Lists the scanned graphs of the user's cloud infrastructure. Call it first: every other tool takes one of these ids as its graph argument. Each graph is a point-in-time snapshot of one environment (e.g. prod or staging), with the time its scan started and completed and the accounts and regions it covers. Responds with { graphs }, grouped by environment with the latest snapshot first. Pass the latest id of an environment unless the user asks about an earlier scan; to compare environments or scans, call the same tool with each id.",
      inputSchema: {},
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () => {
      const storedGraphs = await store.list();
      const graphs = storedGraphs.sort(byEnvironmentThenLatest);
      return {
        content: [
          {
            type: "text" as const,
            text:
              graphs.length === 0
                ? "There are no graphs yet: the user's infrastructure has not been scanned."
                : JSON.stringify({ graphs }),
          },
        ],
      };
    },
  );
}
