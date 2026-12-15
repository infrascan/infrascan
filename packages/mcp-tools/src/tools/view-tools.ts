import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import type { InformationalGraph } from "@infrascan/informational-serializer";
import { GraphResolutionError, type GraphRef, type GraphStore } from "../store";
import {
  applyTranslations,
  GraphTranslationSchema,
  NameSchema,
  type GraphTranslation,
  type ReduceTranslation,
  type RemoveTranslation,
} from "../translations";
import {
  latestOfEachEnvironment,
  recordRendered,
  saveView,
  viewId,
  type UpdateViews,
  type View,
  type ViewStore,
} from "../views";
import type { ResolveState } from "./state";

/** The most node ids one translation's report names; the rest are counted. */
const MAX_NAMED_IDS = 10;

const environmentInput = z
  .string()
  .min(1)
  .max(64)
  .describe(
    "The environment whose latest snapshot to use, e.g. prod: one of the environments list_graphs returns. Ask the user when it is not clear which they mean.",
  );

const translationsInput = z
  .array(GraphTranslationSchema)
  .min(1)
  .max(20)
  .describe(
    'Translations, applied in order, e.g. [{ "type": "reduce", "rule": { "id": "pr-previews", "service": "lambda", "glob": "arn:aws:lambda:*:*:function:pr-*" } }, { "type": "hide-isolated" }].',
  );

function textResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
}

/** The environment's latest snapshot, or an error naming the environments. */
async function latestSnapshot(
  store: GraphStore,
  environment: string,
): Promise<GraphRef> {
  const snapshots = (await store.list()).filter((ref) => ref.view == null);
  const latest = latestOfEachEnvironment(snapshots);
  const found = latest.find((ref) => ref.environment === environment);
  if (found != null) return found;
  if (latest.length === 0) {
    throw new GraphResolutionError("There are no graphs yet: scan first.");
  }
  throw new GraphResolutionError(
    `No environment named ${environment}. The environments are: ${latest
      .map((ref) => ref.environment)
      .sort()
      .join(", ")}.`,
  );
}

/** The nodes a rule collapsed into in `after` that were not in `before`, with how many each holds. */
function newGroups(
  before: InformationalGraph,
  after: InformationalGraph,
  ruleId: string,
) {
  const key = `${ruleId}::count`;
  const existing = new Set(before.nodes.map((node) => node.resource.id));
  return after.nodes.flatMap((node) => {
    const tag = node.tags?.find((candidate) => candidate.key === key);
    return tag == null || existing.has(node.resource.id)
      ? []
      : [{ id: node.resource.id, count: Number(tag.value) }];
  });
}

/** The ids of the nodes in `before` that are not in `after`, in graph order. */
function removedIds(before: InformationalGraph, after: InformationalGraph) {
  const kept = new Set(after.nodes.map((node) => node.resource.id));
  return before.nodes
    .map((node) => node.resource.id)
    .filter((id) => !kept.has(id));
}

/**
 * What one reduce translation did to `graph`, the graph the translations
 * before it left, and a warning when it collapsed nothing.
 */
async function reduceEffect(
  snapshot: InformationalGraph,
  graph: InformationalGraph,
  next: InformationalGraph,
  translation: ReduceTranslation,
  isFirst: boolean,
) {
  const { rule } = translation;
  const groups = newGroups(graph, next, rule.id);
  let warning: string | undefined;
  if (groups.length === 0) {
    // Over the snapshot alone, the rule would have collapsed something.
    const taken =
      !isFirst &&
      newGroups(
        snapshot,
        await applyTranslations(snapshot, [translation]),
        rule.id,
      ).length > 0;
    warning = taken
      ? `Rule ${rule.id} collapsed nothing: the translations before it had already collapsed or removed the nodes it matches, leaving no two under one parent. Remove it, or move it before them.`
      : `Rule ${rule.id} collapsed nothing: no two nodes it matches share a parent. Check what it matches with search_infrastructure, filtering by category ${rule.service} and by id with match glob or regex.`;
  }
  const effect = {
    type: translation.type,
    rule: rule.id,
    collapsed: groups.reduce((sum, group) => sum + group.count, 0),
    into: groups.slice(0, MAX_NAMED_IDS).map((group) => group.id),
    ...(groups.length > MAX_NAMED_IDS ? { groups: groups.length } : {}),
  };
  return { effect, warning };
}

/** The rules whose collapsed nodes are among `nodes`, read from their `<rule id>::count` tags. */
function rulesCollapsedInto(nodes: InformationalGraph["nodes"]) {
  const suffix = "::count";
  const rules = nodes.flatMap((node) =>
    (node.tags ?? []).flatMap(({ key }) =>
      key?.endsWith(suffix) ? [key.slice(0, -suffix.length)] : [],
    ),
  );
  return [...new Set(rules)];
}

/**
 * What the hide-isolated translation at `index` removed from `graph`, the
 * graph the translations before it left, with warnings when it removed
 * nothing or removed the nodes earlier rules collapsed into.
 */
function hideIsolatedEffect(
  graph: InformationalGraph,
  next: InformationalGraph,
  translations: GraphTranslation[],
  index: number,
) {
  const removed = removedIds(graph, next);
  const removedSet = new Set(removed);
  const warnings: string[] = [];
  if (removed.length === 0) {
    const earlier = translations
      .slice(0, index)
      .findIndex((translation) => translation.type === "hide-isolated");
    warnings.push(
      earlier === -1
        ? `hide-isolated (translations[${index}]) removed nothing: every node has an edge or a child. Remove it.`
        : `hide-isolated (translations[${index}]) removed nothing: translations[${earlier}] is also hide-isolated and had already removed every node connected to nothing. Remove this one.`,
    );
  }
  const hiddenRules = rulesCollapsedInto(
    graph.nodes.filter((node) => removedSet.has(node.resource.id)),
  );
  if (hiddenRules.length > 0) {
    warnings.push(
      `hide-isolated (translations[${index}]) also removed the nodes that rule ${hiddenRules.join(
        ", ",
      )} collapsed into, as they connect to nothing, so the view does not show them. Tell the user, or drop the rule.`,
    );
  }
  return {
    effect: {
      type: "hide-isolated" as const,
      removed: removed.length,
      ids: removed.slice(0, MAX_NAMED_IDS),
    },
    warnings,
  };
}

/**
 * What the remove translation at `index` removed from `graph`, with a warning
 * when that includes nodes inside the ones it lists.
 */
function removeEffect(
  graph: InformationalGraph,
  next: InformationalGraph,
  translation: RemoveTranslation,
  index: number,
) {
  const removed = removedIds(graph, next);
  const inside = removed.length - new Set(translation.nodes).size;
  return {
    effect: {
      type: translation.type,
      removed: removed.length,
      ids: removed.slice(0, MAX_NAMED_IDS),
    },
    warnings:
      inside > 0
        ? [
            `remove (translations[${index}]) also removed ${inside} ${
              inside === 1 ? "node" : "nodes"
            } inside the ones it lists.`,
          ]
        : [],
  };
}

/**
 * Applies translations one at a time, as applyTranslations does, so each is
 * measured over the graph the ones before it left: an earlier rule can take
 * the nodes a later one matches, and a later rule can fold an earlier rule's
 * node into its own. Returns node and edge counts, one effect per
 * translation, in order, and warnings for translations that changed nothing or more than they list. Translations given with a saved view's name replace its own, so pass its full list with the change.
 * Throws as applyTranslations does when the translations cannot be applied.
 */
async function effectOf(
  before: InformationalGraph,
  translations: GraphTranslation[],
) {
  const warnings: string[] = [];
  const effects = [];
  let graph = before;
  for (const [index, translation] of translations.entries()) {
    let next: InformationalGraph;
    try {
      next = await applyTranslations(graph, [translation]);
    } catch (err) {
      // Applied alone, a translation cannot name its index or the earlier
      // translations that took the nodes it needs. Applied after them, its
      // error can, so throw that one.
      await applyTranslations(before, translations.slice(0, index + 1));
      throw err;
    }
    if (translation.type === "reduce") {
      const { effect, warning } = await reduceEffect(
        before,
        graph,
        next,
        translation,
        index === 0,
      );
      effects.push(effect);
      if (warning != null) warnings.push(warning);
    } else {
      const effect =
        translation.type === "remove"
          ? removeEffect(graph, next, translation, index)
          : hideIsolatedEffect(graph, next, translations, index);
      effects.push(effect.effect);
      warnings.push(...effect.warnings);
    }
    graph = next;
  }
  return {
    nodes: { before: before.nodes.length, after: graph.nodes.length },
    edges: { before: before.edges.length, after: graph.edges.length },
    effects,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

/** The environment's view with the given name, or an error naming its views. */
async function findView(
  views: Pick<ViewStore, "read">,
  environment: string,
  name: string,
): Promise<View> {
  const environmentViews = await views.read(environment);
  const found = environmentViews.find((view) => view.name === name);
  if (found != null) return found;
  const names = environmentViews.map((view) => view.name);
  throw new GraphResolutionError(
    `${environment} has no view named ${name}. Its views are: ${
      names.length > 0 ? names.join(", ") : "none yet"
    }.`,
  );
}

/**
 * Registers preview_view, which tries translations on an environment's
 * latest snapshot, or shows a saved view in `views`, without saving them.
 * Previewing a saved view as it is records, with `update`, the snapshot it
 * was built over.
 */
export function registerPreviewView(
  server: McpServer,
  store: GraphStore,
  resolveState: ResolveState,
  views: Pick<ViewStore, "read">,
  update: UpdateViews,
): void {
  server.registerTool(
    "preview_view",
    {
      title: "Preview a view (writes view metadata only)",
      description:
        "Tries translations on an environment's latest snapshot without saving them, so you can iterate on a view the user describes, such as collapsing noisy resources (many similar Lambda functions, ECS tasks, queues or log groups) or hiding resources connected to nothing. Give translations to try, a saved view's name to see its translations, or both to try a change to it. Responds with the snapshot, the view (when named), the translations tried, node and edge counts before and after, effects with one entry per translation (the nodes a reduce collapsed into, or how many nodes hide-isolated or remove took out and up to 10 of their ids), and warnings for translations that changed nothing or more than they list. Translations given with a saved view's name replace its own, so pass its full list with the change. Its only write: previewing a saved view as it is records the snapshot it was built over in the view's lastRendered, a metadata-only change to Infrascan's own store that never touches cloud resources.",
      inputSchema: {
        environment: environmentInput,
        view: NameSchema.optional().describe(
          "A saved view of the environment, e.g. no-pr-previews, from list_graphs.",
        ),
        translations: translationsInput
          .optional()
          .describe(
            "Translations to try, applied in order. Omit them to see the saved view's.",
          ),
      },
      // It may record lastRendered, so it is not read-only, but it changes
      // nothing else: it destroys nothing, repeating it changes nothing more,
      // and it reaches no outside system.
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ environment, view, translations }) => {
      const snapshot = await latestSnapshot(store, environment);
      const saved =
        view == null
          ? undefined
          : await findView(views, snapshot.environment, view);
      const tried =
        translations ?? (saved == null ? undefined : saved.translations);
      if (tried == null) {
        throw new GraphResolutionError(
          "Give translations to try, a saved view, or both.",
        );
      }
      const { graph } = await resolveState({
        type: "snapshot",
        id: snapshot.id,
      });
      const effect = await effectOf(graph, tried);
      if (saved != null && translations == null) {
        await update(snapshot.environment, (stored) =>
          recordRendered(stored, saved.name, saved.version, snapshot.id),
        );
      }
      const result = {
        snapshot: snapshot.id,
        ...(saved == null
          ? {}
          : {
              view: {
                name: saved.name,
                description: saved.description,
                version: saved.version,
                ...(saved.lastRendered == null
                  ? {}
                  : { lastRendered: saved.lastRendered }),
              },
            }),
        translations: tried,
        ...effect,
      };
      return textResult(result);
    },
  );
}

const VIEW_METADATA_ONLY =
  "It writes only the view's definition in Infrascan's own store, never cloud resources, so it is low risk.";

/** What fork_view and overwrite_view tell the model, and how they are annotated. */
const SAVE_TOOLS = {
  fork: {
    name: "fork_view",
    title: "Save a new view (view metadata only)",
    description: `Saves a new view of an environment: translations its latest snapshot is seen through, such as collapsing noisy resources, as the user described. Use it for a brand-new view, or to keep a saved view as it is and save a change to it as a new view beside it. It changes no saved view. ${VIEW_METADATA_ONLY} Views keep no history: when the user changes a saved view, ask them whether to keep it (fork_view, under a new name) or replace it (overwrite_view), unless they have said. Try the translations with preview_view first. Responds with graph, the argument every other tool takes to read the view by name, which keeps working as the view changes; pinned, which reads only this exact build; its version; and the same effect report as preview_view.`,
    nameDescription:
      "The new view's name, which no view of the environment has yet, e.g. no-pr-previews.",
    // It only adds a view: nothing is replaced or lost.
    destructiveHint: false,
  },
  overwrite: {
    name: "overwrite_view",
    title: "Replace a saved view (view metadata only)",
    description: `Replaces a saved view of an environment with new translations and description, at its next version. What it replaces is lost, as views keep no history, so use it only when the user has chosen to replace the view; to keep it, use fork_view under a new name. ${VIEW_METADATA_ONLY} Try the translations with preview_view first. Responds with graph, the argument every other tool takes to read the view by name, which is the same before and after the change; pinned, which reads only this exact build; its new version; and the same effect report as preview_view.`,
    nameDescription:
      "The name of the saved view to replace, from list_graphs, e.g. no-pr-previews.",
    // It replaces a saved view's definition, and nothing else.
    destructiveHint: true,
  },
} as const;

/**
 * Registers fork_view, which saves a new view of an environment's latest
 * snapshot with `update`, and overwrite_view, which replaces a saved one.
 */
export function registerSaveViews(
  server: McpServer,
  store: GraphStore,
  resolveState: ResolveState,
  update: UpdateViews,
): void {
  (["fork", "overwrite"] as const).forEach((mode) => {
    const tool = SAVE_TOOLS[mode];
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: {
          environment: environmentInput,
          name: NameSchema.describe(tool.nameDescription),
          description: z
            .string()
            .min(1)
            .max(500)
            .describe(
              "What the view shows, in the user's terms, e.g. prod without per-PR preview stacks.",
            ),
          translations: translationsInput,
        },
        // Closed-world: it changes only Infrascan's own store.
        annotations: {
          readOnlyHint: false,
          destructiveHint: tool.destructiveHint,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      async ({ environment, name, description, translations }) => {
        const snapshot = await latestSnapshot(store, environment);
        const { graph } = await resolveState({
          type: "snapshot",
          id: snapshot.id,
        });
        // Build it first, so a view that cannot be built is not saved.
        const effect = await effectOf(graph, translations);
        const updated = await update(snapshot.environment, (views) =>
          saveView(
            views,
            { name, description, translations },
            mode,
            snapshot.id,
          ),
        );
        const saved = updated.find((view) => view.name === name) as View;
        // The graph argument every query tool takes, ready to pass: by name,
        // which follows the view as it changes, or pinned to this build.
        return textResult({
          graph: { type: "view", environment: snapshot.environment, name },
          pinned: { type: "pinned_view", id: viewId(snapshot.id, saved) },
          version: saved.version,
          ...effect,
        });
      },
    );
  });
}
