import { Graph } from "@infrascan/core";
import {
  serializeGraph,
  type InformationalGraph,
} from "@infrascan/informational-serializer";
import createNodeReducer, {
  type ReducerRule,
} from "@infrascan/node-reducer-plugin";

/**
 * Collapses the nodes that a node reducer rule matches into one node per
 * parent, which keeps their edges and counts them in a `<rule id>::count` tag.
 * The rule matches nodes of its service (their category) by id, by glob or by
 * regex, as @infrascan/node-reducer-plugin documents.
 */
export interface CollapseTranslation {
  type: "collapse";
  rule: ReducerRule;
}

/**
 * GraphTranslation
 *
 * One change to a graph, such as collapsing noisy nodes into one. A view of a
 * graph is a list of translations applied in order, so each can build on the
 * ones before it.
 *
 * Each kind of translation is one member of this union, told apart by `type`.
 * Adding a kind means adding a member and a case in applyTranslations.
 */
export type GraphTranslation = CollapseTranslation;

/** A core Graph holding the informational graph's nodes and edges. */
function toGraph(graph: InformationalGraph) {
  const built = Graph();
  graph.nodes.forEach((node) => built.addNode(node));
  graph.edges.forEach((edge) => built.addEdge(edge));
  return built;
}

/**
 * applyTranslations
 *
 * Applies translations to a graph in order and returns the translated graph.
 * Pure: the given graph is left as it is. With no translations it is returned
 * unchanged.
 */
export async function applyTranslations(
  graph: InformationalGraph,
  translations: GraphTranslation[],
): Promise<InformationalGraph> {
  if (translations.length === 0) return graph;

  const built = toGraph(graph);
  for (const translation of translations) {
    switch (translation.type) {
      case "collapse":
        // Each translation builds on the graph the ones before it left.
        await createNodeReducer([translation.rule]).handler(built);
        break;
      default:
        throw new Error(
          `Unknown graph translation ${JSON.stringify(
            (translation as { type: unknown }).type,
          )}`,
        );
    }
  }
  return serializeGraph(built);
}
