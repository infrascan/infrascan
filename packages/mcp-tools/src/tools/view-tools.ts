import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import type { InformationalGraph } from "@infrascan/informational-serializer";
import { GraphResolutionError, type GraphRef, type GraphStore } from "../store";
import {
  applyTranslations,
  GraphTranslationSchema,
  NameSchema,
  type GraphTranslation,
} from "../translations";
import { latestOfEachEnvironment, type View, type ViewStore } from "../views";
import { READ_ONLY_ANNOTATIONS } from "./annotations";
import type { ResolveState } from "./state";

/** The most collapsed nodes a rule's report names; the rest are counted. */
const MAX_NAMED_GROUPS = 10;

/** The latest snapshot of the environment, or of the only environment when none is named. */
async function latestSnapshot(
  store: GraphStore,
  environment: string | undefined,
): Promise<GraphRef> {
  const snapshots = (await store.list()).filter((ref) => ref.view == null);
  const latest = latestOfEachEnvironment(snapshots);
  const names = latest.map((ref) => ref.environment).sort();
  if (environment != null) {
    const found = latest.find((ref) => ref.environment === environment);
    if (found != null) return found;
    throw new GraphResolutionError(
      `No environment named ${environment}. The environments are: ${names.join(
        ", ",
      )}.`,
    );
  }
  if (latest.length === 1) return latest[0];
  if (latest.length === 0) {
    throw new GraphResolutionError("There are no graphs yet: scan first.");
  }
  throw new GraphResolutionError(
    `There are ${
      latest.length
    } environments, so pass one as environment: ${names.join(", ")}.`,
  );
}

/** What translations did to a graph: node and edge counts, and each rule's collapsed nodes. */
function effectOf(
  before: InformationalGraph,
  after: InformationalGraph,
  translations: GraphTranslation[],
) {
  const warnings: string[] = [];
  const rules = translations.map(({ rule }) => {
    const key = `${rule.id}::count`;
    const groups = after.nodes.flatMap((node) => {
      const tag = node.tags?.find((candidate) => candidate.key === key);
      return tag == null
        ? []
        : [{ id: node.resource.id, count: Number(tag.value) }];
    });
    if (groups.length === 0) {
      warnings.push(
        `Rule ${rule.id} collapsed nothing: no two nodes it matches share a parent. Check what it matches with search_infrastructure, filtering by category ${rule.service} and by id with match glob or regex.`,
      );
    }
    return {
      rule: rule.id,
      collapsed: groups.reduce((sum, group) => sum + group.count, 0),
      into: groups.slice(0, MAX_NAMED_GROUPS).map((group) => group.id),
      ...(groups.length > MAX_NAMED_GROUPS ? { groups: groups.length } : {}),
    };
  });
  return {
    nodes: { before: before.nodes.length, after: after.nodes.length },
    edges: { before: before.edges.length, after: after.edges.length },
    rules,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

/** The environment's view with the given name, or an error naming its views. */
async function findView(
  views: ViewStore,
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
 * latest snapshot, or shows a saved view in `views`, without saving
 * anything.
 */
export function registerPreviewView(
  server: McpServer,
  store: GraphStore,
  resolveState: ResolveState,
  views: ViewStore,
): void {
  server.registerTool(
    "preview_view",
    {
      title: "Preview a view of the infrastructure",
      description:
        "Tries translations on an environment's latest snapshot without saving them, so you can iterate on a view the user describes, such as hiding noisy resources (many similar Lambda functions, ECS tasks, queues or log groups). Give translations to try, a saved view's name to see its translations, or both to try a change to it. Responds with the snapshot, the view (when named), the translations tried, node and edge counts before and after, the nodes each rule collapsed into, and warnings for rules that collapsed nothing.",
      inputSchema: {
        environment: z
          .string()
          .min(1)
          .max(64)
          .optional()
          .describe(
            "The environment, e.g. prod, from list_graphs. Its latest snapshot is used. Omit it only when there is a single environment.",
          ),
        view: NameSchema.optional().describe(
          "A saved view of the environment, e.g. no-pr-previews, from list_graphs.",
        ),
        translations: z
          .array(GraphTranslationSchema)
          .min(1)
          .max(20)
          .optional()
          .describe(
            'Translations to try, applied in order, e.g. [{ "type": "reduce", "rule": { "id": "pr-previews", "service": "lambda", "glob": "arn:aws:lambda:*:*:function:pr-*" } }]. Omit them to see the saved view\'s.',
          ),
      },
      annotations: READ_ONLY_ANNOTATIONS,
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
      const { graph } = await resolveState(snapshot.id);
      const translated = await applyTranslations(graph, tried);
      const result = {
        snapshot: snapshot.id,
        ...(saved == null
          ? {}
          : {
              view: {
                name: saved.name,
                description: saved.description,
                version: saved.version,
              },
            }),
        translations: tried,
        ...effectOf(graph, translated, tried),
      };
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    },
  );
}
