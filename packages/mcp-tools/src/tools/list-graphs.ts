import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { GraphRef, GraphStore } from "../store";
import { latestOfEachEnvironment } from "../views";
import { READ_ONLY_ANNOTATIONS } from "./annotations";

const snapshotOf = (ref: GraphRef) => ref.view?.snapshot ?? ref.id;

/**
 * By environment, then latest snapshot first (an environment's latest
 * snapshot has its largest id), each followed by its views. A view's id sorts
 * after its snapshot's, but listing the snapshot first keeps it the default.
 */
function byEnvironmentThenLatest(a: GraphRef, b: GraphRef): number {
  if (a.environment !== b.environment) {
    return a.environment < b.environment ? -1 : 1;
  }
  if (snapshotOf(a) !== snapshotOf(b)) {
    return snapshotOf(a) < snapshotOf(b) ? 1 : -1;
  }
  if ((a.view == null) !== (b.view == null)) return a.view == null ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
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
      description: `Lists the scanned graphs of the user's cloud infrastructure. Call it first: every other tool names one of these graphs as its graph argument. Each graph is a point-in-time snapshot of one environment (e.g. prod or staging), with the time its scan started and completed and the accounts and regions it covers. Responds with { environments, graphs }: environments names each environment with its latest snapshot's id, and graphs are grouped by environment with the latest snapshot first. Pass the latest snapshot, { "type": "snapshot", "id": ... }, unless the user asks about an earlier scan; to compare environments or scans, call the same tool with each. A graph with a view field is a view of the snapshot it names: the same scan with translations applied, such as collapsing many similar resources into one node. Read it by name, { "type": "view", "environment": ..., "name": ... }, which follows the view as it changes; its id pins this exact build, { "type": "pinned_view", "id": ... }. Use a view when the user asks for it or the snapshot is too noisy; use the snapshot for exact detail on every resource.`,
      inputSchema: {},
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () => {
      const storedGraphs = await store.list();
      const graphs = storedGraphs.sort(byEnvironmentThenLatest);
      // In environment order, as graphs are sorted by environment.
      const environments = latestOfEachEnvironment(
        graphs.filter((ref) => ref.view == null),
      ).map((ref) => ({ name: ref.environment, latest: ref.id }));
      return {
        content: [
          {
            type: "text" as const,
            text:
              graphs.length === 0
                ? "There are no graphs yet: the user's infrastructure has not been scanned."
                : JSON.stringify({ environments, graphs }),
          },
        ],
      };
    },
  );
}
