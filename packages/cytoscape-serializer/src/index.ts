import type { InformationalGraph } from "@infrascan/informational-serializer";
import type { Graph, Node, Readable } from "@infrascan/shared-types";

interface CytoscapeNodeData
  extends Omit<
    Readable<Node>,
    "parent" | "incomingEdges" | "outgoingEdges" | "children"
  > {
  id: string;
  /**
   * Parent node (account, region etc). Always one of the graph's nodes: a
   * parent that is not among them is left out, and the node is top-level.
   */
  parent?: string;
  name?: string;
  service?: string;
  /**
   * The node's `$graph.nodeType`
   */
  type?: string;
}

/**
 * A node on the graph in Cytoscape format
 */
export interface CytoscapeNode {
  group: "nodes";
  data: CytoscapeNodeData;
}

interface CytoscapeEdgeData {
  id: string;
  name: string;
  /**
   * Source Node
   */
  source: string;
  /**
   * Target Node
   */
  target: string;
  metadata?: Record<string, unknown>;
}

/**
 * An edge connecting two nodes within a graph
 */
export type CytoscapeEdge = {
  group: "edges";
  /**
   * Unique ID for the edge
   */
  data: CytoscapeEdgeData;
};

/**
 * Generic type for elements in a graph
 */
export type CytoscapeGraph = CytoscapeNode | CytoscapeEdge;

export type EdgeTarget = {
  name: string;
  target: string;
};

/** A node's own state, without its links to other nodes. */
type NodeState = Omit<
  Readable<Node>,
  "parent" | "incomingEdges" | "outgoingEdges" | "children"
>;

/** An edge, with its ends given by resource id. */
interface EdgeState {
  id: string;
  name?: string;
  source: string;
  target: string;
  metadata?: Record<string, unknown>;
}

/**
 * The Cytoscape elements for `nodes` and `edges`. Only visual nodes are
 * emitted. Cytoscape refuses to build a graph holding an edge whose source or
 * target is not one of its nodes, so edges that touch a node not emitted (e.g.
 * an informational node) are dropped too. A parent that is not emitted, or is
 * the node itself, is left out: Cytoscape would ignore it, and leaving it out
 * means `data.parent` always names a node in the graph.
 *
 * Copies each node's top-level fields and leaves the nodes given unchanged.
 */
function toElements(nodes: NodeState[], edges: EdgeState[]): CytoscapeGraph[] {
  const visual = nodes.filter((node) => node.$graph.nodeClass === "visual");
  const nodeIds = new Set(visual.map((node) => node.resource.id));

  const cytoscapeNodes = visual.map((node): CytoscapeNode => {
    const { id } = node.resource;
    const defaultParent =
      node.location?.code && node.tenant.tenantId
        ? `${node.tenant.tenantId}-${node.location?.code}`
        : node.tenant.tenantId;
    const parent = node.$graph.parent ?? defaultParent;
    return {
      group: "nodes",
      data: {
        ...node,
        id,
        ...(parent !== id && nodeIds.has(parent) ? { parent } : {}),
        name: node.resource.name,
        type: node.$graph.nodeType,
      },
    };
  });

  const cytoscapeEdges = edges
    .filter((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target))
    .map(
      (edge): CytoscapeEdge => ({
        group: "edges",
        data: {
          id: edge.id,
          name: edge.name as string,
          source: edge.source,
          target: edge.target,
          metadata: edge.metadata,
        },
      }),
    );

  return [...cytoscapeNodes, ...cytoscapeEdges];
}

export function serializeGraph(graph: Graph): CytoscapeGraph[] {
  const nodes = graph.nodes.map((node): NodeState => {
    const { parent, incomingEdges, outgoingEdges, children, ...state } = node;
    return state;
  });
  const edges = graph.edges.map(
    (edge): EdgeState => ({
      id: edge.id,
      name: edge.name,
      source: edge.source.resource.id,
      target: edge.target.resource.id,
      metadata: edge.metadata,
    }),
  );
  return toElements(nodes, edges);
}

/**
 * serializeInformationalGraph
 *
 * The Cytoscape elements for an informational graph, `{ nodes, edges }` as
 * `@infrascan/informational-serializer` writes it, or as a view of one is
 * built from it (with nodes collapsed or removed). Emits what serializeGraph
 * emits for the graph the informational graph was serialized from.
 *
 * Leaves the graph given unchanged, so it can render a graph that is cached
 * and shared. Elements share nested values (such as tags) with it.
 */
export function serializeInformationalGraph(
  graph: InformationalGraph,
): CytoscapeGraph[] {
  return toElements(graph.nodes, graph.edges);
}
