import { Graph } from "@infrascan/core";
import type {
  Graph as CoreGraph,
  Node,
  Readable,
} from "@infrascan/shared-types";
import type {
  InformationalGraph,
  Node as InformationalNode,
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

/** The most node ids one remove translation can list. */
export const MAX_REMOVE_NODES = 100;

const RemoveTranslationSchema = z
  .strictObject({
    type: z.literal("remove"),
    nodes: z
      .array(z.string().min(1).max(2048))
      .min(1)
      .max(MAX_REMOVE_NODES)
      .check((ctx) => {
        const seen = new Set<string>();
        ctx.value.forEach((id, index) => {
          if (seen.has(id)) {
            ctx.issues.push({
              code: "custom",
              message: `${id} is listed more than once: list each id once`,
              input: id,
              path: [index],
            });
          }
          seen.add(id);
        });
      })
      .describe(
        `Up to ${MAX_REMOVE_NODES} exact resource ids (usually ARNs) of the nodes to remove, e.g. ["arn:aws:s3:::prod-old-exports"], from search_infrastructure. Ids are exact, never patterns: to remove every node a pattern matches, collapse them with a reduce rule first, then remove the collapsed node, <parent id>-<rule id>.`,
      ),
  })
  .meta({
    description:
      "Removes the given nodes, with their edges and every node inside them.",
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
    RemoveTranslationSchema,
  ])
  .describe(
    "One change to the graph. reduce collapses the nodes its rule matches under each parent into one node, which keeps their edges and counts them. hide-isolated removes the resources connected to nothing: nodes with no edges and no children, and then the parents (such as VPCs or regions) that leaves empty. An edge to a security group, network ACL or other network resource counts as a connection. remove removes the nodes it lists by id, with their edges and everything inside them, such as a VPC's subnets; a listed id the graph does not hold fails the view.",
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

/**
 * Removes the listed nodes, by resource id, with their edges and their
 * descendants. Fails when a listed id is not in the graph.
 */
export type RemoveTranslation = z.infer<typeof RemoveTranslationSchema>;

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

function hasEdges(node: Readable<Node>): boolean {
  return (
    Object.keys(node.incomingEdges).length > 0 ||
    Object.keys(node.outgoingEdges).length > 0
  );
}

/**
 * Removes every isolated node (no edges and no children), then each parent
 * that becomes isolated once its last child is gone, up to the root. Every
 * edge counts, including those to informational nodes such as security
 * groups.
 *
 * Children are counted once, then counted down as they are removed: listing
 * a parent's children after each removal would cost the size of the parent,
 * such as a whole region, for every node removed from it.
 */
function hideIsolated(graph: CoreGraph) {
  const { nodes } = graph;
  const children = new Map<Readable<Node>, number>();
  for (const { parent } of nodes) {
    if (parent != null) children.set(parent, (children.get(parent) ?? 0) + 1);
  }
  const queue = nodes.filter((node) => !children.has(node) && !hasEdges(node));
  while (queue.length > 0) {
    const node = queue.pop() as Readable<Node>;
    const { parent } = node;
    graph.removeNode(node.$graph.id);
    if (parent != null) {
      const left = (children.get(parent) ?? 1) - 1;
      children.set(parent, left);
      // A parent joins the queue once, when its last child is removed.
      if (left === 0 && !hasEdges(parent)) queue.push(parent);
    }
  }
}

/** The node and every node inside it, the deepest first. */
function withDescendants(node: Readable<Node>): Readable<Node>[] {
  return [...Object.values(node.children ?? {}).flatMap(withDescendants), node];
}

/**
 * Why a node is no longer in the graph a translation sees: the earlier
 * translation, by index, that collapsed or removed it, and for a reduce the
 * id of the node it was collapsed into.
 */
interface Fate {
  index: number;
  translation: GraphTranslation;
  into?: string;
}

/** Characters of a glob or a regex that no resource id holds. */
const PATTERN = /[*?^$[\]|]/;

/** Why a missing id is missing, and what to pass instead, for the model. */
function describeMissing(
  graph: CoreGraph,
  fates: Map<string, Fate>,
  id: string,
): string {
  const fate = fates.get(id);
  if (fate?.translation.type === "reduce") {
    return `${id} was collapsed by translations[${fate.index}] (rule ${fate.translation.rule.id}) into ${fate.into}: remove ${fate.into}, or move this remove before translations[${fate.index}]`;
  }
  if (fate != null) {
    return `${id} was already removed by translations[${fate.index}] (${fate.translation.type}): drop it`;
  }
  if (PATTERN.test(id)) {
    return `${id} is a pattern, and remove takes exact ids: collapse the nodes it matches with a reduce rule first, then remove the collapsed node, <parent id>-<rule id>`;
  }
  const labelled = graph.nodes.filter((node) => node.$graph.label === id);
  if (labelled.length === 1) {
    return `${id} is the label of ${labelled[0].resource.id}: pass that id`;
  }
  return `${id} is not in the graph: find the exact resource id with search_infrastructure`;
}

/**
 * Removes the listed nodes and their descendants. Every id is looked up
 * before anything is removed, so listing a node and one inside it removes
 * both, and a missing id fails the translation with nothing removed, saying
 * why each is missing from the `fates` of the nodes earlier translations
 * took out.
 */
function removeNodes(
  graph: CoreGraph,
  ids: string[],
  fates: Map<string, Fate>,
  index: number,
) {
  const listed = new Set(ids);
  const found = new Map(
    graph.nodes
      .filter((node) => listed.has(node.resource.id))
      .map((node) => [node.resource.id, node]),
  );
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length > 0) {
    throw new Error(
      `remove (translations[${index}]) lists ${
        missing.length === 1 ? "an id" : "ids"
      } the graph does not hold. ${missing
        .map((id) => describeMissing(graph, fates, id))
        .join(". ")}`,
    );
  }
  const removed = new Set<string>();
  for (const node of found.values()) {
    for (const member of withDescendants(node)) {
      if (!removed.has(member.$graph.id)) {
        removed.add(member.$graph.id);
        graph.removeNode(member.$graph.id);
      }
    }
  }
}

/**
 * A core Graph over the informational graph's nodes and edges, and the
 * informational node each of its nodes was built from.
 *
 * The graph does not clone its nodes: translating copies no node state, so
 * its cost follows the number of nodes, not their size. No translation
 * changes a node in place. They only add and remove nodes and edges.
 */
function toGraph(graph: InformationalGraph) {
  const built = Graph({ cloneNodes: false });
  const sources = new WeakMap<Readable<Node>, InformationalNode>();
  graph.nodes.forEach((node) => {
    built.addNode(node);
    sources.set(built.getNode(node.$graph.id) as Readable<Node>, node);
  });
  graph.edges.forEach((edge) => built.addEdge(edge));
  return { built, sources };
}

/** A node a translation added, without the core Graph's references. */
function withoutReferences(node: Readable<Node>): InformationalNode {
  const copy: Partial<Readable<Node>> = { ...node };
  delete copy.incomingEdges;
  delete copy.outgoingEdges;
  delete copy.children;
  delete copy.parent;
  return copy as InformationalNode;
}

/**
 * What one translation did to the graph the translations before it left.
 */
export interface TranslationStep {
  translation: GraphTranslation;
  /** The nodes it took out, in graph order. */
  removed: InformationalNode[];
  /** The nodes it added, in graph order: the nodes a reduce collapsed into. */
  added: InformationalNode[];
}

/** A translated graph, and what each translation did on the way to it. */
export interface Translated {
  graph: InformationalGraph;
  /** One step per translation, in order. */
  steps: TranslationStep[];
}

/**
 * translate
 *
 * Applies translations to a graph in order, each to the graph the ones
 * before it left, and reports what each did. The graph is built once and
 * every translation changes that one build, so the report costs no further
 * copies of the graph.
 *
 * The given graph is left as it is. The translated graph holds the same node
 * objects for the nodes no translation took out, so treat both as read-only.
 * Throws, with a message for the model, when a translation cannot be applied.
 */
export async function translate(
  graph: InformationalGraph,
  translations: GraphTranslation[],
): Promise<Translated> {
  if (translations.length === 0) return { graph, steps: [] };

  const { built, sources } = toGraph(graph);
  const informational = (node: Readable<Node>) =>
    sources.get(node) ?? withoutReferences(node);
  const fates = new Map<string, Fate>();
  const steps: TranslationStep[] = [];
  let { nodes } = built;
  for (const [index, translation] of translations.entries()) {
    const before = nodes;
    switch (translation.type) {
      case "reduce":
        await createNodeReducer([toReducerRule(translation.rule)]).handler(
          built,
        );
        break;
      case "hide-isolated":
        hideIsolated(built);
        break;
      case "remove":
        removeNodes(built, translation.nodes, fates, index);
        break;
      default:
        throw new Error(
          `Unknown graph translation ${JSON.stringify(
            (translation as { type: unknown }).type,
          )}`,
        );
    }
    ({ nodes } = built);
    const removed = before.filter(
      (node) => built.getNode(node.$graph.id) !== node,
    );
    // Only a reduce adds nodes.
    const known = translation.type === "reduce" ? new Set(before) : undefined;
    const added = known == null ? [] : nodes.filter((node) => !known.has(node));
    // Record what took each node out, for remove's errors.
    for (const node of removed) {
      const { id, parent } = node.$graph;
      if (!fates.has(id)) {
        fates.set(id, {
          index,
          translation,
          ...(translation.type === "reduce"
            ? // The reducer's id for a collapsed node.
              {
                into:
                  parent == null
                    ? translation.rule.id
                    : `${parent}-${translation.rule.id}`,
              }
            : {}),
        });
      }
    }
    steps.push({
      translation,
      removed: removed.map(informational),
      added: added.map(informational),
    });
  }
  return {
    graph: {
      nodes: nodes.map(informational),
      edges: built.edges.map((edge) => ({
        id: edge.id,
        name: edge.name,
        source: edge.source.resource.id,
        target: edge.target.resource.id,
        metadata: edge.metadata,
      })),
    },
    steps,
  };
}

/**
 * applyTranslations
 *
 * Applies translations to a graph in order and returns the translated graph.
 * The given graph is left as it is. With no translations it is returned
 * unchanged; otherwise the translated graph holds the same node objects for
 * the nodes no translation took out, so treat both as read-only.
 */
export async function applyTranslations(
  graph: InformationalGraph,
  translations: GraphTranslation[],
): Promise<InformationalGraph> {
  const translated = await translate(graph, translations);
  return translated.graph;
}
