import type { GraphData, GraphEdge, GraphElement, GraphNode } from "./types";

/**
 * The graph in the form the layout and the renderer work on: nodes and edges are numbered, and what is known about
 * each sits in arrays indexed by that number, so walking a large graph touches no objects.
 */
export interface GraphModel {
  nodes: GraphNode[];
  edges: GraphEdge[];
  index: Map<string, number>;
  /** Index of each node's parent, or -1. */
  parent: Int32Array;
  /** 0 for a node with no parent. */
  depth: Uint16Array;
  children: number[][];
  /** Nodes with no parent. */
  roots: number[];
  edgeSource: Int32Array;
  edgeTarget: Int32Array;
  /** Centre of each node. */
  x: Float32Array;
  y: Float32Array;
  /** Size of each node. */
  w: Float32Array;
  h: Float32Array;
  /**
   * 1 for each node that is not shown: one hidden itself, or inside a hidden box. Hidden nodes are left out of the
   * layout and of everything drawn, as are the edges that touch them.
   */
  hidden: Uint8Array;
  /**
   * For node `i`, `incident[incidentStart[i] .. incidentStart[i + 1]]` are the edges that touch it. An edge from a
   * node to itself is listed once.
   */
  incidentStart: Int32Array;
  incident: Int32Array;
}

function asString(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number") {
    return String(value);
  }
  return undefined;
}

function field(data: Record<string, unknown>, key: string): unknown {
  const nested = data[key];
  return nested != null && typeof nested === "object"
    ? (nested as Record<string, unknown>)
    : undefined;
}

/**
 * Converts the elements `@infrascan/cytoscape-serializer` writes into graph data.
 */
export function fromElements(elements: GraphElement[]): GraphData {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  elements.forEach((element) => {
    if (element == null || element.data == null) {
      return;
    }
    const { data } = element;
    const isEdge =
      element.group === "edges" ||
      (element.group == null && data.source != null && data.target != null);
    if (isEdge) {
      const source = asString(data.source);
      const target = asString(data.target);
      if (source != null && target != null) {
        edges.push({
          id: asString(data.id),
          source,
          target,
          label: asString(data.name),
          data,
        });
      }
      return;
    }
    const id = asString(data.id);
    if (id == null) {
      return;
    }
    const graphInfo = field(data, "$graph") as
      | Record<string, unknown>
      | undefined;
    nodes.push({
      id,
      hidden: data.hidden === true ? true : undefined,
      parent: asString(data.parent),
      label:
        asString(data.name) ??
        asString(data.label) ??
        asString(graphInfo?.label),
      type: asString(data.type) ?? asString(graphInfo?.nodeType),
      icon: asString(data.icon),
      data,
    });
  });
  return { nodes, edges };
}

/**
 * Accepts either graph data or serialized elements.
 */
export function toGraphData(input: GraphData | GraphElement[]): GraphData {
  return Array.isArray(input) ? fromElements(input) : input;
}

/**
 * Works out which nodes are not shown, given the ones hidden themselves: those, and everything inside them.
 */
export function hiddenFrom(
  model: Pick<GraphModel, "parent" | "children" | "roots">,
  own: Uint8Array,
): Uint8Array {
  const hidden = new Uint8Array(own.length);
  const queue = model.roots.slice();
  for (let head = 0; head < queue.length; head += 1) {
    const node = queue[head];
    const above = model.parent[node];
    hidden[node] =
      own[node] === 1 || (above !== -1 && hidden[above] === 1) ? 1 : 0;
    const below = model.children[node];
    for (let c = 0; c < below.length; c += 1) {
      queue.push(below[c]);
    }
  }
  return hidden;
}

/**
 * Builds the model of a graph. Input that cannot be drawn is dropped rather than refused: a node whose id repeats an
 * earlier one, an edge with an end that is not in the graph, and a `parent` that is
 * missing or would make a node its own ancestor.
 */
export function buildModel(data: GraphData): GraphModel {
  const nodes: GraphNode[] = [];
  const index = new Map<string, number>();
  data.nodes.forEach((node) => {
    if (node == null || node.id == null || index.has(node.id)) {
      return;
    }
    index.set(node.id, nodes.length);
    nodes.push(node);
  });

  const count = nodes.length;
  const parent = new Int32Array(count).fill(-1);
  for (let i = 0; i < count; i += 1) {
    const parentId = nodes[i].parent;
    const parentIndex = parentId != null ? index.get(parentId) : undefined;
    if (parentIndex != null && parentIndex !== i) {
      parent[i] = parentIndex;
    }
  }

  // Cut every loop of parents at the node it is found from. `seen` holds the walk each node was last visited by, so a
  // walk that meets its own mark has gone round a loop.
  const seen = new Int32Array(count).fill(-1);
  const settled = new Uint8Array(count);
  for (let i = 0; i < count; i += 1) {
    let current = i;
    while (current !== -1 && settled[current] === 0) {
      if (seen[current] === i) {
        parent[current] = -1;
        break;
      }
      seen[current] = i;
      current = parent[current];
    }
    current = i;
    while (current !== -1 && settled[current] === 0) {
      settled[current] = 1;
      current = parent[current];
    }
  }

  const children: number[][] = new Array(count);
  for (let i = 0; i < count; i += 1) {
    children[i] = [];
  }
  const roots: number[] = [];
  for (let i = 0; i < count; i += 1) {
    if (parent[i] === -1) {
      roots.push(i);
    } else {
      children[parent[i]].push(i);
    }
  }

  const depth = new Uint16Array(count);
  const queue = roots.slice();
  for (let head = 0; head < queue.length; head += 1) {
    const node = queue[head];
    const below = children[node];
    for (let c = 0; c < below.length; c += 1) {
      depth[below[c]] = depth[node] + 1;
      queue.push(below[c]);
    }
  }

  const edges: GraphEdge[] = [];
  const sources: number[] = [];
  const targets: number[] = [];
  data.edges.forEach((edge) => {
    if (edge == null) {
      return;
    }
    const source = index.get(edge.source);
    const target = index.get(edge.target);
    if (source == null || target == null) {
      return;
    }
    edges.push(edge);
    sources.push(source);
    targets.push(target);
  });
  const edgeSource = Int32Array.from(sources);
  const edgeTarget = Int32Array.from(targets);

  const incidentStart = new Int32Array(count + 1);
  for (let e = 0; e < edges.length; e += 1) {
    incidentStart[edgeSource[e] + 1] += 1;
    // An edge from a node to itself touches it once.
    if (edgeTarget[e] !== edgeSource[e]) {
      incidentStart[edgeTarget[e] + 1] += 1;
    }
  }
  for (let i = 0; i < count; i += 1) {
    incidentStart[i + 1] += incidentStart[i];
  }
  const incident = new Int32Array(edges.length * 2);
  const cursor = incidentStart.slice(0, count);
  for (let e = 0; e < edges.length; e += 1) {
    incident[cursor[edgeSource[e]]] = e;
    cursor[edgeSource[e]] += 1;
    if (edgeTarget[e] !== edgeSource[e]) {
      incident[cursor[edgeTarget[e]]] = e;
      cursor[edgeTarget[e]] += 1;
    }
  }

  return {
    nodes,
    edges,
    index,
    parent,
    depth,
    children,
    roots,
    edgeSource,
    edgeTarget,
    x: new Float32Array(count),
    y: new Float32Array(count),
    w: new Float32Array(count),
    h: new Float32Array(count),
    hidden: hiddenFrom(
      { parent, children, roots },
      Uint8Array.from(nodes, (node) => (node.hidden ? 1 : 0)),
    ),
    incidentStart,
    incident,
  };
}

export function isGroup(model: GraphModel, node: number): boolean {
  return model.children[node].length > 0;
}

/**
 * Every node inside `node`, at any depth.
 */
export function descendants(model: GraphModel, node: number): number[] {
  const found: number[] = [];
  const stack = model.children[node].slice();
  while (stack.length > 0) {
    const current = stack.pop() as number;
    found.push(current);
    const below = model.children[current];
    for (let c = 0; c < below.length; c += 1) {
      stack.push(below[c]);
    }
  }
  return found;
}
