import { EdgeConflictError } from "@infrascan/core";
import { Minimatch } from "minimatch";

import type {
  Graph,
  Node,
  Readable,
  Writable,
  Edge,
  Location,
} from "@infrascan/shared-types";

/**
 * Rule based on a glob selector. Globs are evaluated using the `minimatch` library.
 *
 * The id for the rule should be in kebab case, as it used as part of the id for the resulting nodes.
 */
export interface GlobRule {
  id: string;
  glob: string;
  service: string;
}

/**
 * Rule based on a regex.
 *
 * The id for the rule should be in kebab case, as it used as part of the id for the resulting nodes.
 */
export interface RegexRule {
  id: string;
  regex: RegExp;
  service: string;
}

export type ReducerRule = GlobRule | RegexRule;

function isGlobRule(rule: ReducerRule): rule is GlobRule {
  return "glob" in rule;
}

function isRegexRule(rule: ReducerRule): rule is RegexRule {
  return "regex" in rule;
}

/**
 * The rule as a test of node ids. A glob is parsed once here, rather than
 * for every node it is tested against.
 */
export function ruleMatcher(rule: ReducerRule): (id: string) => boolean {
  if (isGlobRule(rule)) {
    const glob = new Minimatch(rule.glob);
    return (id) => glob.match(id);
  }
  if (isRegexRule(rule)) {
    // Not regex.test: with a global or sticky regex, test carries lastIndex
    // over from the previous call, which skips nodes. search ignores lastIndex.
    return (id) => id.search(rule.regex) !== -1;
  }
  return () => false;
}

export function applyRule(rule: ReducerRule, node: Readable<Node>): boolean {
  return ruleMatcher(rule)(node.$graph.id);
}

export function addEdgeToGraphIfNotExists(
  graph: Graph,
  edge: Pick<Writable<Edge>, "name" | "metadata" | "source" | "target">,
) {
  try {
    graph.addEdge(edge);
  } catch (err: unknown) {
    if (err instanceof EdgeConflictError) {
      return;
    }
    throw err;
  }
}

/**
 * The region every node is in, with every zone any of them is in, so region and zone filters find the collapsed node.
 * Undefined when the nodes are not all in one region, e.g. global resources whose parent is an account.
 */
export function sharedLocation(nodes: Readable<Node>[]): Location | undefined {
  const code = nodes[0]?.location?.code;
  if (code == null || nodes.some((node) => node.location?.code !== code)) {
    return undefined;
  }
  const zones = [
    ...new Set(nodes.flatMap((node) => node.location?.zone ?? [])),
  ].sort();
  return zones.length > 0 ? { code, zone: zones } : { code };
}

/**
 * Collapse nodes matching the given rules.
 * - Create a new Node using naming scheme: `{parent.id}-{rule.id}`, or `{rule.id}` for nodes without a parent
 * - Migrate all matching nodes' edges, with their metadata, to the new Node.
 *   Edges between two of the matching nodes are dropped rather than becoming self-loops.
 *   When several edges collapse into one, the first edge's name and metadata are kept.
 * - The caller deletes the original Nodes
 */
export function collapseNodes(
  parent: string | undefined,
  nodes: Readable<Node>[],
  graph: Graph,
  rule: ReducerRule,
): Writable<Node> {
  const id = parent != null ? `${parent}-${rule.id}` : rule.id;
  const newNode: Writable<Node> = {
    $graph: {
      id,
      label: id,
      parent,
      nodeClass: nodes[0]?.$graph.nodeClass ?? "visual",
      nodeType: nodes[0]?.$graph.nodeType,
    },
    tenant: nodes[0].tenant,
    location: sharedLocation(nodes),
    $metadata: nodes[0].$metadata,
    resource: {
      category: rule.service,
      subcategory: rule.id,
      id,
      name: id,
    },
    tags: [
      {
        key: `${rule.id}::count`,
        value: `${nodes.length}`,
      },
    ],
    incomingEdges: {},
    outgoingEdges: {},
    parent,
  };
  graph.addNode(newNode);

  const collapsedIds = new Set(nodes.map((node) => node.$graph.id));
  // The new node's edges so far, so that an edge many of the nodes share is
  // added once, rather than added again and refused for each of them.
  const targets = new Set<string>();
  const sources = new Set<string>();
  for (const node of nodes) {
    Object.values(node.outgoingEdges).forEach((outgoing) => {
      const target = outgoing.target.$graph.id;
      if (collapsedIds.has(target)) {
        return;
      }
      if (!targets.has(target)) {
        targets.add(target);
        addEdgeToGraphIfNotExists(graph, {
          name: outgoing.name,
          source: newNode.$graph.id,
          target,
          metadata: outgoing.metadata,
        });
      }
      graph.removeEdge(outgoing.id);
    });
    Object.values(node.incomingEdges).forEach((incoming) => {
      const source = incoming.source.$graph.id;
      if (collapsedIds.has(source)) {
        return;
      }
      if (!sources.has(source)) {
        sources.add(source);
        addEdgeToGraphIfNotExists(graph, {
          name: incoming.name,
          source,
          target: newNode.$graph.id,
          metadata: incoming.metadata,
        });
      }
      graph.removeEdge(incoming.id);
    });
  }

  return newNode;
}

export function reduceGraphWithRules(
  rules: Record<string, ReducerRule[]>,
  graph: Graph,
) {
  for (const [service, serviceRules] of Object.entries(rules)) {
    for (const rule of serviceRules) {
      // Read the graph again for each rule, as an earlier rule may have removed nodes this one matches.
      // Unclear how collapsing a node with children would work, ignore all non-leaf nodes.
      const matches = ruleMatcher(rule);
      const nodesToCollapse = graph.nodes.filter(
        (node) =>
          node.resource.category === service &&
          Object.keys(node.children ?? {}).length === 0 &&
          matches(node.$graph.id),
      );

      const nodesByParent = new Map<string | undefined, Readable<Node>[]>();
      for (const node of nodesToCollapse) {
        const siblings = nodesByParent.get(node.$graph.parent) ?? [];
        siblings.push(node);
        nodesByParent.set(node.$graph.parent, siblings);
      }

      for (const [parent, nodes] of nodesByParent) {
        // Collapsing a single node would replace it with a placeholder and remove no noise.
        if (nodes.length > 1) {
          collapseNodes(parent, nodes, graph, rule);
          nodes.forEach((node) => graph.removeNode(node.$graph.id));
        }
      }
    }
  }
}
