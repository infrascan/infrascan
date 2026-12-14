import { createHash } from "node:crypto";
import type { InformationalGraph } from "@infrascan/informational-serializer";
import type { GraphRef, GraphStore } from "./store";
import { applyTranslations, type GraphTranslation } from "./translations";

/**
 * View
 *
 * A named list of translations, such as collapsing noisy nodes, that an
 * environment's latest snapshot is seen through.
 */
export interface View {
  /** Unique within its environment, and part of the view's graph id, e.g. no-pr-previews. */
  name: string;
  translations: GraphTranslation[];
}

/** The views of an environment; throws, with a message for the model, when they cannot be read. */
export type LoadViews = (environment: string) => Promise<View[]>;

/** Joins a view's snapshot id and name in its graph id. Snapshot ids never contain it. */
const VIEW_SEPARATOR = "~";

/**
 * A view's graph id: `<snapshot id>~<name>-<hash>`. The hash covers the
 * translations, so a changed view gets a new id. Graph ids must name
 * contents that never change, as createStateResolver caches each by id.
 */
function viewId(snapshot: string, view: View): string {
  // JSON.stringify writes a RegExp as {}, which would hide a changed regex.
  const translations = JSON.stringify(view.translations, (_, value) =>
    value instanceof RegExp ? String(value) : value,
  );
  const hash = createHash("sha256")
    .update(translations)
    .digest("hex")
    .slice(0, 8);
  return `${snapshot}${VIEW_SEPARATOR}${view.name}-${hash}`;
}

/** Each environment's latest snapshot: snapshot ids sort by their scan's start time. */
function latestOfEachEnvironment(refs: GraphRef[]): GraphRef[] {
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
 * with a `view` field naming it and its snapshot, so every tool reads it
 * through its `graph` argument. A view's graph is built when it is first
 * read, by applying its translations to the snapshot's graph.
 */
export function withViews(store: GraphStore, loadViews: LoadViews): GraphStore {
  async function listViews() {
    const snapshots = await store.list();
    const views = await Promise.all(
      latestOfEachEnvironment(snapshots).map(async (snapshot) => {
        const environmentViews = await loadViews(snapshot.environment);
        return environmentViews.map((view) => ({
          view,
          ref: {
            ...snapshot,
            id: viewId(snapshot.id, view),
            view: { name: view.name, snapshot: snapshot.id },
          },
        }));
      }),
    );
    return { snapshots, views: views.flat() };
  }

  return {
    async list() {
      const { snapshots, views } = await listViews();
      return [...snapshots, ...views.map(({ ref }) => ref)];
    },

    async get(id): Promise<InformationalGraph | undefined> {
      const isView = id.includes(VIEW_SEPARATOR);
      if (!isView) return store.get(id);
      const { views } = await listViews();
      const found = views.find(({ ref }) => ref.id === id);
      if (found == null) return undefined;
      const graph = await store.get(found.ref.view.snapshot);
      if (graph == null) return undefined;
      return applyTranslations(graph, found.view.translations);
    },
  };
}
