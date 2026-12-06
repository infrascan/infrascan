import { Graph } from "@infrascan/core";
import type {
  Node,
  InformationalGraph,
} from "@infrascan/informational-serializer";

/**
 * ScanState
 *
 * The parsed, in-memory representation of a scan's InformationalGraph.
 * Built once per snapshot and cached by its id: a snapshot never changes, so
 * neither does its ScanState.
 *
 * Keeping this as a plain data object (no I/O) makes it straightforward to
 * construct hand-crafted instances in unit tests.
 */
export interface ScanState {
  /** Raw graph as parsed from the JSON. Useful for simple array filters. */
  graph: InformationalGraph;
  /** Node lookup by resource ID — O(1) access for graph traversal. */
  nodeMap: Record<string, Node>;
  /** Live @infrascan/core Graph instance for edge/neighbour traversal. */
  deserializedGraph: ReturnType<typeof Graph>;
}

/**
 * buildScanState
 *
 * Converts a parsed InformationalGraph into a ScanState.  Pure function —
 * no I/O, so the graph can come from a file, object storage or a
 * hand-crafted test fixture.
 */
export function buildScanState(graph: InformationalGraph): ScanState {
  const nodeMap: Record<string, Node> = {};
  const deserializedGraph = Graph();

  graph.nodes.forEach((node) => {
    nodeMap[node.resource.id] = node;
    deserializedGraph.addNode(node);
    if (node.$graph.parent != null) {
      deserializedGraph.addChild(node.$graph.parent, node.resource.id);
    }
  });

  graph.edges.forEach((edge) => {
    deserializedGraph.addEdge({ ...edge, metadata: {} });
  });

  return { graph, nodeMap, deserializedGraph };
}

/**
 * ResolveState
 *
 * Resolves the snapshot id a tool call names in its `graph` argument to that
 * snapshot's ScanState. With no id, it resolves the only snapshot when there
 * is exactly one. It throws, with a message for the model, when the id
 * matches no snapshot or none was given and there is a choice.
 *
 * The query tools depend only on this function, never on a store, so tests
 * can resolve to a hand-crafted ScanState.
 */
export type ResolveState = (graph?: string) => Promise<ScanState>;
