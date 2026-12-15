import { Graph } from "@infrascan/core";
import type {
  Graph as CoreGraph,
  Node,
  Readable,
} from "@infrascan/shared-types";
import {
  serializeGraph,
  type InformationalGraph,
} from "@infrascan/informational-serializer";
import createNodeReducer, {
  type ReducerRule,
} from "@infrascan/node-reducer-plugin";
import * as z from "zod";

/** Names in views (view names, rule ids) become part of graph and node ids. */
export const NameSchema = z
  .string()
  .regex(
    /^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?$/,
    "Use 1 to 64 lowercase letters, digits and hyphens, starting and ending with a letter or digit, e.g. pr-previews",
  );

const ReduceRuleSchema = z
  .strictObject({
    id: NameSchema.describe(
      "Names the rule. Each collapsed node's id is <parent id>-<rule id>, e.g. pr-previews.",
    ),
    service: z
      .string()
      .min(1)
      .max(256)
      .describe(
        "The category of the nodes to collapse, e.g. lambda. get_available_categories lists them.",
      ),
    glob: z
      .string()
      .min(1)
      .max(2048)
      .optional()
      .describe(
        "Matches node ids, e.g. arn:aws:lambda:*:*:function:pr-*. A * does not match across a /, so give each /-separated part of an ARN its own pattern, or use regex. Give glob or regex, not both.",
      ),
    regex: z
      .string()
      .min(1)
      .max(2048)
      .optional()
      .describe(
        "Matches node ids anywhere unless anchored, e.g. ^arn:aws:ecs:[^:]+:\\d+:service/prod/. Give regex or glob, not both.",
      ),
  })
  .superRefine((rule, ctx) => {
    if ((rule.glob == null) === (rule.regex == null)) {
      ctx.addIssue({
        code: "custom",
        message: 'Give the rule either "glob" or "regex"',
      });
    }
    if (rule.regex == null) return;
    try {
      RegExp(rule.regex);
    } catch (err) {
      ctx.addIssue({
        code: "custom",
        message: `Invalid regex: ${(err as Error).message}`,
        path: ["regex"],
      });
    }
  })
  // The check above is not part of the JSON Schema that tools publish, so
  // declare it there too: exactly one of glob and regex is required.
  .meta({
    description:
      "Collapses the nodes of a category whose ids match exactly one of glob or regex.",
    oneOf: [{ required: ["glob"] }, { required: ["regex"] }],
  });

const ReduceTranslationSchema = z.strictObject({
  type: z.literal("reduce"),
  rule: ReduceRuleSchema,
});

const HideIsolatedTranslationSchema = z
  .strictObject({
    type: z.literal("hide-isolated"),
  })
  .meta({
    description:
      "Removes every node with no edges and no children, then each parent left with no edges and no children.",
  });

/**
 * GraphTranslationSchema
 *
 * Validates one translation, as written by a model or stored in a file.
 * Translations are plain JSON (a regex is its source text), so the same
 * value is a tool's input, a file's content and a database row.
 */
export const GraphTranslationSchema = z
  .discriminatedUnion("type", [
    ReduceTranslationSchema,
    HideIsolatedTranslationSchema,
  ])
  .describe(
    "One change to the graph. reduce collapses the nodes its rule matches under each parent into one node, which keeps their edges and counts them. hide-isolated removes the resources connected to nothing: nodes with no edges and no children, and then the parents (such as VPCs or regions) that leaves empty. An edge to a security group, network ACL or other network resource counts as a connection.",
  );

/**
 * Collapses the nodes that a node reducer rule matches into one node per
 * parent, which keeps their edges and counts them in a `<rule id>::count` tag.
 * The rule matches nodes of its service (their category) by id, by glob or by
 * regex, as @infrascan/node-reducer-plugin documents.
 */
export type ReduceTranslation = z.infer<typeof ReduceTranslationSchema>;

/**
 * Removes the nodes connected to nothing: those with no edges and no
 * children, then every parent that leaves with neither.
 */
export type HideIsolatedTranslation = z.infer<
  typeof HideIsolatedTranslationSchema
>;

/** A node reducer rule with a glob, or a regex as its source text. */
export type ReduceRule = ReduceTranslation["rule"];

/**
 * GraphTranslation
 *
 * One change to a graph, such as collapsing noisy nodes into one. A view of a
 * graph is a list of translations applied in order, so each can build on the
 * ones before it.
 *
 * Each kind of translation is one member of this union, told apart by `type`.
 * Adding a kind means adding a member to GraphTranslationSchema and a case in
 * applyTranslations.
 */
export type GraphTranslation = z.infer<typeof GraphTranslationSchema>;

/** The plugin's rule, with a regex compiled. */
function toReducerRule({ id, service, glob, regex }: ReduceRule): ReducerRule {
  if (regex != null) return { id, service, regex: RegExp(regex) };
  if (glob != null) return { id, service, glob };
  throw new Error(`Rule ${id} has neither a glob nor a regex`);
}

function isIsolated(node: Readable<Node>): boolean {
  return (
    Object.keys(node.incomingEdges).length === 0 &&
    Object.keys(node.outgoingEdges).length === 0 &&
    Object.keys(node.children ?? {}).length === 0
  );
}

/**
 * Removes every isolated node, then each parent that becomes isolated once
 * its last child is gone, up to the root. Every edge counts, including those
 * to informational nodes such as security groups.
 */
function hideIsolated(graph: CoreGraph) {
  const queue = graph.nodes.filter(isIsolated);
  while (queue.length > 0) {
    const node = queue.pop() as Readable<Node>;
    const { parent } = node;
    graph.removeNode(node.$graph.id);
    // A parent joins the queue once, when its last child is removed.
    if (parent != null && isIsolated(parent)) queue.push(parent);
  }
}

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
      case "reduce":
        // Each translation builds on the graph the ones before it left.
        await createNodeReducer([toReducerRule(translation.rule)]).handler(
          built,
        );
        break;
      case "hide-isolated":
        hideIsolated(built);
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
