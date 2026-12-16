import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import type { InformationalGraph } from "@infrascan/informational-serializer";
import { GraphResolutionError, type GraphRef, type GraphStore } from "../store";
import {
  GraphTranslationSchema,
  NameSchema,
  translate,
  type GraphTranslation,
  type ReduceTranslation,
  type RemoveTranslation,
  type TranslationStep,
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
import { buildFlexibleMatcher } from "./types";

/** The most node ids one translation's report names; the rest are counted. */
const MAX_NAMED_IDS = 10;

export const environmentInput = z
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

export function textResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
}

/** The environment's latest snapshot, or an error naming the environments. */
export async function latestSnapshot(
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

/** The nodes a reduce collapsed into, with how many each holds. */
function groupsOf({ added }: TranslationStep, ruleId: string) {
  const key = `${ruleId}::count`;
  return added.flatMap((node) => {
    const tag = node.tags?.find((candidate) => candidate.key === key);
    return tag == null
      ? []
      : [{ id: node.resource.id, count: Number(tag.value) }];
  });
}

/**
 * A glob read as if `*` matched across a `/` and `?` matched one character,
 * which minimatch's do not: a glob that matches no id but matches some this
 * way was written for whole ARNs.
 */
function slashBlindGlob(glob: string): (id: string) => boolean {
  const source = glob
    .split("")
    .map((char) => {
      if (char === "*") return ".*";
      if (char === "?") return ".";
      return char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    })
    .join("");
  const regex = new RegExp(`^${source}$`);
  return (id) => regex.test(id);
}

/**
 * Why a rule collapsed nothing over `snapshot`, the graph it saw: no node
 * has its category; none of that category has an id it matches; or those it
 * matches are each alone under their parent.
 */
function whyNothingCollapsed(
  snapshot: InformationalGraph,
  { service, glob, regex }: ReduceTranslation["rule"],
): string {
  const ofService = snapshot.nodes.filter(
    (node) => node.resource.category === service,
  );
  if (ofService.length === 0) {
    const categories = [
      ...new Set(snapshot.nodes.map((node) => node.resource.category)),
    ].sort();
    return `no node has category ${service}, so it matches nothing. Set service to one of the categories: ${categories.join(
      ", ",
    )}.`;
  }
  const matches =
    glob != null
      ? buildFlexibleMatcher("glob", glob)
      : buildFlexibleMatcher("regex", regex as string);
  const matched = ofService.filter((node) => matches(node.$graph.id)).length;
  if (matched === 0) {
    const ids = ofService.map((node) => node.$graph.id);
    const acrossSlash =
      glob != null && ids.some(slashBlindGlob(glob))
        ? " Its * would match them across a /, but a glob * stops at each /: give each /-separated part its own pattern, or use regex."
        : "";
    return `its ${glob != null ? "glob" : "regex"} matches none of the ${
      ofService.length
    } ${service} node ids.${acrossSlash} Check what it matches with search_infrastructure, filtering by category ${service} and by id with match ${
      glob != null ? "glob" : "regex"
    }.`;
  }
  return `it matches ${matched} ${service} ${
    matched === 1 ? "node" : "nodes"
  }, but no two share a parent, and a rule collapses only nodes under one parent.`;
}

/**
 * What one reduce translation did, and a warning when it collapsed nothing.
 * `alone` says whether the rule collapses anything over the snapshot alone.
 */
async function reduceEffect(
  snapshot: InformationalGraph,
  step: TranslationStep,
  translation: ReduceTranslation,
  alone: () => Promise<boolean>,
) {
  const { rule } = translation;
  const groups = groupsOf(step, rule.id);
  let warning: string | undefined;
  if (groups.length === 0) {
    warning = (await alone())
      ? `Rule ${rule.id} collapsed nothing: the translations before it had already collapsed or removed the nodes it matches, leaving no two under one parent. Remove it, or move it before them.`
      : `Rule ${rule.id} collapsed nothing: ${whyNothingCollapsed(
          snapshot,
          rule,
        )}`;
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

/** How many nodes a step took out, and the ids of the first few. */
function removedBy({ removed }: TranslationStep) {
  return {
    removed: removed.length,
    ids: removed.slice(0, MAX_NAMED_IDS).map((node) => node.resource.id),
  };
}

/**
 * What the hide-isolated translation at `index` removed, with warnings when
 * it removed nothing or removed the nodes earlier rules collapsed into.
 */
function hideIsolatedEffect(
  step: TranslationStep,
  translations: GraphTranslation[],
  index: number,
) {
  const warnings: string[] = [];
  if (step.removed.length === 0) {
    const earlier = translations
      .slice(0, index)
      .findIndex((translation) => translation.type === "hide-isolated");
    warnings.push(
      earlier === -1
        ? `hide-isolated (translations[${index}]) removed nothing: every node has an edge or a child. Remove it.`
        : `hide-isolated (translations[${index}]) removed nothing: translations[${earlier}] is also hide-isolated and had already removed every node connected to nothing. Remove this one.`,
    );
  }
  const hiddenRules = rulesCollapsedInto(step.removed);
  if (hiddenRules.length > 0) {
    warnings.push(
      `hide-isolated (translations[${index}]) also removed the nodes that rule ${hiddenRules.join(
        ", ",
      )} collapsed into, as they connect to nothing, so the view does not show them. Tell the user, or drop the rule.`,
    );
  }
  return {
    effect: { type: "hide-isolated" as const, ...removedBy(step) },
    warnings,
  };
}

/**
 * What the remove translation at `index` removed, with a warning when that
 * includes nodes inside the ones it lists.
 */
function removeEffect(
  step: TranslationStep,
  translation: RemoveTranslation,
  index: number,
) {
  const inside = step.removed.length - new Set(translation.nodes).size;
  return {
    effect: { type: translation.type, ...removedBy(step) },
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
 * Applies the translations to `before` and reports what each did to the
 * graph the ones before it left: an earlier rule can take the nodes a later
 * one matches, and a later rule can fold an earlier rule's node into its
 * own. Returns node and edge counts, one effect per translation, in order,
 * and warnings for translations that changed nothing or more than they list.
 * The graph is built once for all of them (see translate). Throws as
 * applyTranslations does when the translations cannot be applied.
 */
export async function translatedWithEffect(
  before: InformationalGraph,
  translations: GraphTranslation[],
) {
  const { graph, steps } = await translate(before, translations);
  const warnings: string[] = [];
  const effects = [];
  for (const [index, step] of steps.entries()) {
    const { translation } = step;
    if (translation.type === "reduce") {
      const { effect, warning } = await reduceEffect(
        before,
        step,
        translation,
        // Only asked of a rule that collapsed nothing. The first rule saw
        // the snapshot itself, so it would collapse nothing alone either.
        async () =>
          index > 0 &&
          (await translate(before, [translation])).steps[0].added.length > 0,
      );
      effects.push(effect);
      if (warning != null) warnings.push(warning);
    } else {
      const effect =
        translation.type === "remove"
          ? removeEffect(step, translation, index)
          : hideIsolatedEffect(step, translations, index);
      effects.push(effect.effect);
      warnings.push(...effect.warnings);
    }
  }
  return {
    graph,
    effect: {
      nodes: { before: before.nodes.length, after: graph.nodes.length },
      edges: { before: before.edges.length, after: graph.edges.length },
      effects,
      ...(warnings.length > 0 ? { warnings } : {}),
    },
  };
}

/** translatedWithEffect's report alone. */
async function effectOf(
  before: InformationalGraph,
  translations: GraphTranslation[],
) {
  return (await translatedWithEffect(before, translations)).effect;
}

/** The environment's view with the given name, or an error naming its views. */
export async function findView(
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
        const save = (views: View[]) =>
          saveView(
            views,
            { name, description, translations },
            mode,
            snapshot.id,
          );
        // Refuse a name that does not suit the mode before loading or
        // building anything: saveView throws, and the views are left as
        // they are.
        await update(snapshot.environment, (views) => {
          save(views);
          return views;
        });
        const { graph } = await resolveState({
          type: "snapshot",
          id: snapshot.id,
        });
        // Build it first, so a view that cannot be built is not saved.
        const effect = await effectOf(graph, translations);
        const updated = await update(snapshot.environment, save);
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
