import type { InformationalGraph } from "@infrascan/informational-serializer";
import * as z from "zod";
import type { GraphRef, GraphStore } from "./store";
import {
  applyTranslations,
  GraphTranslationSchema,
  NameSchema,
} from "./translations";

/**
 * ViewSchema
 *
 * Validates a view as it is stored: a named list of translations, such as
 * collapsing noisy nodes, that an environment's latest snapshot is seen
 * through. A view keeps no history: changing it replaces it, or saves the
 * change as a new view.
 */
export const ViewSchema = z.strictObject({
  /** Unique within its environment, and part of the view's graph id, e.g. no-pr-previews. */
  name: NameSchema,
  /** What the view shows, in the user's terms. */
  description: z.string(),
  /**
   * Counts the view's changes, starting at 1, and is part of its graph id,
   * so a changed view gets a new id. Raise it with every change.
   */
  version: z.number().int().min(1),
  translations: z.array(GraphTranslationSchema),
});

export type View = z.infer<typeof ViewSchema>;

/**
 * ViewStore
 *
 * Where each environment's views are kept.
 */
export interface ViewStore {
  /** The environment's views, none when it has none. Throws, with a message for the model, when they cannot be read. */
  read(environment: string): Promise<View[]>;
}

/** Joins a view's snapshot id and name in its graph id. Snapshot ids never contain it. */
const VIEW_SEPARATOR = "~";

/**
 * A view's graph id: `<snapshot id>~<name>@v<version>`. Graph ids must name
 * contents that never change, as createStateResolver caches each by id, and
 * a view's contents change only with its snapshot or its version.
 */
function viewId(snapshot: string, view: View): string {
  return `${snapshot}${VIEW_SEPARATOR}${view.name}@v${view.version}`;
}

/** Each environment's latest snapshot: snapshot ids sort by their scan's start time. */
export function latestOfEachEnvironment(refs: GraphRef[]): GraphRef[] {
  const latest = new Map<string, GraphRef>();
  for (const ref of refs) {
    const current = latest.get(ref.environment);
    if (current == null || ref.id > current.id) {
      latest.set(ref.environment, ref);
    }
  }
  return [...latest.values()];
}

/**
 * withViews
 *
 * A GraphStore serving `store`'s snapshots and, for each environment, its
 * views of the latest snapshot. Each view is listed as a graph of its own,
 * with a `view` field describing it, so every tool reads it through its
 * `graph` argument. A view's graph is built when it is first read, by
 * applying its translations to the snapshot's graph.
 */
export function withViews(store: GraphStore, views: ViewStore): GraphStore {
  async function listViews() {
    const snapshots = await store.list();
    const listed = await Promise.all(
      latestOfEachEnvironment(snapshots).map(async (snapshot) => {
        const environmentViews = await views.read(snapshot.environment);
        return environmentViews.map((view) => ({
          view,
          ref: {
            ...snapshot,
            id: viewId(snapshot.id, view),
            view: {
              name: view.name,
              version: view.version,
              description: view.description,
              snapshot: snapshot.id,
            },
          },
        }));
      }),
    );
    return { snapshots, views: listed.flat() };
  }

  return {
    async list() {
      const listed = await listViews();
      return [...listed.snapshots, ...listed.views.map(({ ref }) => ref)];
    },

    async get(id): Promise<InformationalGraph | undefined> {
      const isView = id.includes(VIEW_SEPARATOR);
      if (!isView) return store.get(id);
      const found = (await listViews()).views.find(({ ref }) => ref.id === id);
      if (found == null) return undefined;
      const graph = await store.get(found.ref.view.snapshot);
      if (graph == null) return undefined;
      return applyTranslations(graph, found.view.translations);
    },
  };
}
