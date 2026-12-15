import { NodeConflictError, NodeNotFoundError } from "@infrascan/core";
import type {
  Node,
  InformationalGraph,
} from "@infrascan/informational-serializer";
import type { GraphSelector } from "./graph-input";

/**
 * ScanState
 *
 * The parsed, in-memory representation of a scan's InformationalGraph.
 * Built once per snapshot and cached by its id: a snapshot never changes, so
 * neither does its ScanState.
 *
 * It indexes the graph's own nodes and copies none of them, so a ScanState
 * costs little more memory than the graph it was built from. Treat it, and
 * the graph, as read-only.
 *
 * Keeping this as a plain data object (no I/O) makes it straightforward to
 * construct hand-crafted instances in unit tests.
 */
export interface ScanState {
  /** Raw graph as parsed from the JSON. Useful for simple array filters. */
  graph: InformationalGraph;
  /** Node lookup by resource ID — O(1) access for graph traversal. */
  nodeMap: Record<string, Node>;
  /** The nodes of each `$graph.nodeType`, in graph order. */
  nodesByType: ReadonlyMap<string, readonly Node[]>;
  /**
   * The ids of the nodes each node shares an edge with, by `$graph.id`: the
   * targets of its outgoing edges, then the sources of its incoming ones.
   * Every node has an entry, empty when it has no edges.
   */
  neighbours: ReadonlyMap<string, readonly string[]>;
}

/**
 * buildScanState
 *
 * Converts a parsed InformationalGraph into a ScanState.  Pure function —
 * no I/O, so the graph can come from a file, object storage or a
 * hand-crafted test fixture.
 *
 * Throws for a graph that does not hold together: two nodes with one id, a
 * node listed before its parent, or an edge to a node the graph lacks.
 */
export function buildScanState(graph: InformationalGraph): ScanState {
  const nodeMap: Record<string, Node> = {};
  const nodesByType = new Map<string, Node[]>();
  const neighbours = new Map<string, string[]>();

  graph.nodes.forEach((node) => {
    const { id, parent, nodeType } = node.$graph;
    if (neighbours.has(id)) throw new NodeConflictError(id);
    if (parent != null && !neighbours.has(parent)) {
      throw new NodeNotFoundError(parent);
    }
    neighbours.set(id, []);
    nodeMap[node.resource.id] = node;
    const sameType = nodesByType.get(nodeType);
    if (sameType == null) nodesByType.set(nodeType, [node]);
    else sameType.push(node);
  });

  // Two passes, so each node's outgoing neighbours come before its incoming.
  graph.edges.forEach(({ source, target }) => {
    const ofSource = neighbours.get(source);
    if (ofSource == null) throw new NodeNotFoundError(source);
    if (!neighbours.has(target)) throw new NodeNotFoundError(target);
    ofSource.push(target);
  });
  graph.edges.forEach(({ source, target }) => {
    neighbours.get(target)?.push(source);
  });

  return { graph, nodeMap, nodesByType, neighbours };
}

/**
 * ResolveState
 *
 * Resolves the graph a tool call names in its `graph` argument (a snapshot,
 * a view by name, or a pinned view) to that graph's ScanState. It throws,
 * with a message for the model, when it names no graph.
 *
 * The query tools depend only on this function, never on a store, so tests
 * can resolve to a hand-crafted ScanState.
 */
export type ResolveState = (graph: GraphSelector) => Promise<ScanState>;
