import type { InformationalGraph } from "@infrascan/informational-serializer";
import * as z from "zod";
import { recent } from "./cache";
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
  /**
   * The last snapshot the view was built over without an error, and at
   * which version: recorded by fork_view and overwrite_view, and by preview_view when it
   * previews the saved view.
   */
  lastRendered: z
    .strictObject({ version: z.number().int().min(1), snapshot: z.string() })
    .optional(),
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
  /** Replaces the environment's views. */
  write(environment: string, views: View[]): Promise<void>;
}

/** Joins a view's snapshot id and name in its graph id. Snapshot ids never contain it. */
const VIEW_SEPARATOR = "~";

/**
 * A view's graph id: `<snapshot id>~<name>@v<version>`. Graph ids must name
 * contents that never change, as createStateResolver caches each by id, and
 * a view's contents change only with its snapshot or its version.
 */
export function viewId(snapshot: string, view: View): string {
  return `${snapshot}${VIEW_SEPARATOR}${view.name}@v${view.version}`;
}

/**
 * How a view is saved. `fork` (fork_view) saves it as a new view, under a
 * name no view has yet, leaving every saved view as it is. `overwrite`
 * (overwrite_view) replaces the saved view with its name, so what it
 * replaced is gone.
 */
export type SaveMode = "fork" | "overwrite";

/** A view as fork_view and overwrite_view give it. */
export type ViewChange = Pick<View, "name" | "description" | "translations">;

/**
 * Saves a view among an environment's views, in `mode`, recording that it
 * was built over `snapshot`, as fork_view and overwrite_view build it first. A fork is added
 * at version 1; an overwrite takes the place of the view it replaces, at
 * its next version. Pure: returns the views after the save. Throws, with a
 * message for the model, when the name does not suit the mode.
 */
export function saveView(
  views: View[],
  change: ViewChange,
  mode: SaveMode,
  snapshot: string,
): View[] {
  const existing = views.find((view) => view.name === change.name);
  if (mode === "fork") {
    if (existing != null) {
      throw new Error(
        `There is already a view named ${change.name}. Ask the user whether to replace it (overwrite_view) or keep it and save the change under a new name (fork_view).`,
      );
    }
    return [
      ...views,
      { ...change, version: 1, lastRendered: { version: 1, snapshot } },
    ];
  }
  if (existing == null) {
    const names = views.map((view) => view.name);
    throw new Error(
      `There is no view named ${change.name} to overwrite. The views are: ${
        names.length > 0 ? names.join(", ") : "none yet"
      }. To save a new view, use fork_view.`,
    );
  }
  const version = existing.version + 1;
  const saved = { ...change, version, lastRendered: { version, snapshot } };
  return views.map((view) => (view === existing ? saved : view));
}

/**
 * Records that the named view was built over `snapshot` at `version`, unless
 * that is recorded already or the view has changed since. Pure: returns the
 * views given when there is nothing to record.
 */
export function recordRendered(
  views: View[],
  name: string,
  version: number,
  snapshot: string,
): View[] {
  const view = views.find((candidate) => candidate.name === name);
  if (view == null || view.version !== version) return views;
  const { lastRendered } = view;
  if (lastRendered?.version === version && lastRendered.snapshot === snapshot) {
    return views;
  }
  return views.map((candidate) =>
    candidate === view
      ? { ...view, lastRendered: { version, snapshot } }
      : candidate,
  );
}

/**
 * Changes an environment's views: reads them, changes them and, when the
 * change returns other views, writes those. Resolves to the views after it.
 */
export type UpdateViews = (
  environment: string,
  change: (views: View[]) => View[],
) => Promise<View[]>;

/**
 * Updates a ViewStore's views one at a time, so that two updates at once do
 * not each write the views without the other's change.
 */
export function serialisedUpdates(store: ViewStore): UpdateViews {
  let queue: Promise<unknown> = Promise.resolve();
  return (environment, change) => {
    const update = queue.then(async () => {
      const views = await store.read(environment);
      const changed = change(views);
      if (changed !== views) await store.write(environment, changed);
      return changed;
    });
    queue = update.catch(() => undefined);
    return update;
  };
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
 * How many snapshots' graphs withViews keeps to build views over. Views are
 * only ever of an environment's latest snapshot, so a few cover the
 * environments in use.
 */
const MAX_SNAPSHOT_GRAPHS = 4;

/**
 * withViews
 *
 * A GraphStore serving `store`'s snapshots and, for each environment, its
 * views of the latest snapshot. Each view is listed as a graph of its own,
 * with a `view` field describing it, so every tool reads it through its
 * `graph` argument. A view's graph is built when it is first read, by
 * applying its translations to the snapshot's graph.
 *
 * It keeps the graphs of the snapshots last read, so that building a view,
 * or its next version, does not read and parse its snapshot again. A
 * snapshot and the views built over it share that one graph.
 */
export function withViews(
  store: GraphStore,
  views: Pick<ViewStore, "read">,
): GraphStore {
  const remember = recent<InformationalGraph | undefined>(MAX_SNAPSHOT_GRAPHS);
  const snapshotGraph = (id: string) => remember(id, () => store.get(id));

  return {
    async list() {
      const snapshots = await store.list();
      const listed = await Promise.all(
        latestOfEachEnvironment(snapshots).map(async (snapshot) => {
          const environmentViews = await views.read(snapshot.environment);
          return environmentViews.map((view) => ({
            ...snapshot,
            id: viewId(snapshot.id, view),
            view: {
              name: view.name,
              version: view.version,
              description: view.description,
              snapshot: snapshot.id,
            },
          }));
        }),
      );
      return [...snapshots, ...listed.flat()];
    },

    async get(id): Promise<InformationalGraph | undefined> {
      const [snapshotId] = id.split(VIEW_SEPARATOR);
      if (snapshotId === id) return snapshotGraph(id);
      // A view is of its environment's latest snapshot, so only that
      // environment's views are read.
      const snapshots = await store.list();
      const snapshot = latestOfEachEnvironment(snapshots).find(
        (ref) => ref.id === snapshotId,
      );
      if (snapshot == null) return undefined;
      const environmentViews = await views.read(snapshot.environment);
      const view = environmentViews.find(
        (candidate) => viewId(snapshot.id, candidate) === id,
      );
      if (view == null) return undefined;
      const graph = await snapshotGraph(snapshot.id);
      if (graph == null) return undefined;
      try {
        return await applyTranslations(graph, view.translations);
      } catch (err) {
        const last = view.lastRendered;
        throw new Error(
          `View ${view.name} v${view.version} could not be built over ${
            snapshot.id
          }: ${(err as Error).message}. ${
            last == null
              ? "It has never been built."
              : `It was last built over ${last.snapshot}, at v${last.version}.`
          } Fix it with preview_view and overwrite_view.`,
        );
      }
    },
  };
}
