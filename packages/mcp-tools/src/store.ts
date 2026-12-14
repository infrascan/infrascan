import type { InformationalGraph } from "@infrascan/informational-serializer";
import type { ScanMetadata } from "@infrascan/shared-types";
import {
  buildScanState,
  type ResolveState,
  type ScanState,
} from "./tools/state";

/**
 * GraphRef
 *
 * The manifest of one snapshot: an immutable graph from one scan of an
 * environment. list_graphs returns these, so a model can tell which graphs
 * exist and what each covers without loading any of them.
 */
export interface GraphRef {
  /**
   * Names the snapshot's contents, which never change: a new scan makes a new
   * id. By convention `<environment>-YYYYMMDDHHMMSS`, the scan's start time in
   * UTC, so an environment's latest snapshot is its largest id.
   */
  id: string;
  /** The environment the snapshot belongs to, e.g. prod. */
  environment: string;
  /** When the scan started, ISO 8601 in UTC. */
  startedAt: string;
  /** When the scan completed, ISO 8601 in UTC. */
  completedAt: string;
  /** The accounts and regions scanned. */
  scans: ScanMetadata[];
  /**
   * Present when this graph is a view (see withViews). Its other fields are
   * the snapshot's.
   */
  view?: {
    name: string;
    /** The view's current version, which its id ends with. */
    version: number;
    /** What the view shows, in the user's terms. */
    description: string;
    /** The id of the snapshot it is a view of. */
    snapshot: string;
  };
}

/**
 * GraphStore
 *
 * Persists snapshots, and knows nothing about MCP or ScanState. The server
 * asks the store on every call, so a store can pick up snapshots written
 * after the server started.
 */
export interface GraphStore {
  /** Every committed snapshot's manifest, in no particular order. */
  list(): Promise<GraphRef[]>;
  /**
   * The informational graph of the snapshot with this id, or undefined when
   * there is none. The id can come from a model, so a store validates it
   * before using it to build a path or key.
   */
  get(id: string): Promise<InformationalGraph | undefined>;
}

/** The most snapshot ids named in an error message. */
const MAX_LISTED_IDS = 10;

function describeIds(refs: GraphRef[]): string {
  const ids = refs.map((ref) => ref.id).sort();
  const shown = ids.slice(0, MAX_LISTED_IDS).join(", ");
  return ids.length > MAX_LISTED_IDS
    ? `${shown} and ${ids.length - MAX_LISTED_IDS} more`
    : shown;
}

/**
 * Thrown when a tool call's graph cannot be resolved. Tool handlers let it
 * propagate: the MCP server returns its message to the model as a tool error.
 */
export class GraphResolutionError extends Error {
  override name = "GraphResolutionError";
}

/**
 * createStateResolver
 *
 * The glue between a GraphStore and the query tools: resolves a snapshot id
 * to a ScanState, building each snapshot's ScanState once. Snapshots are
 * immutable, so caching by id is always correct.
 *
 * With no id, it uses the only snapshot when the store holds exactly one,
 * and otherwise throws rather than guess which environment was meant.
 */
export function createStateResolver(store: GraphStore): ResolveState {
  const cache = new Map<string, Promise<ScanState>>();

  async function load(id: string): Promise<ScanState> {
    const graph = await store.get(id);
    if (graph == null) {
      throw new GraphResolutionError(
        `No graph with id ${id}. Call list_graphs for the available ids.`,
      );
    }
    return buildScanState(graph);
  }

  async function resolveId(graph: string | undefined): Promise<string> {
    if (graph != null) return graph;
    // A view is a way of seeing a snapshot, not a choice between scans.
    const refs = (await store.list()).filter((ref) => ref.view == null);
    if (refs.length === 1) return refs[0].id;
    if (refs.length === 0) {
      throw new GraphResolutionError(
        "There are no graphs yet: scan the infrastructure first.",
      );
    }
    throw new GraphResolutionError(
      `There are ${refs.length} graphs, so pass one as graph: ${describeIds(
        refs,
      )}. Call list_graphs to see each graph's environment, scan time and scope.`,
    );
  }

  return async (graph) => {
    const id = await resolveId(graph);
    let state = cache.get(id);
    if (state == null) {
      state = load(id);
      cache.set(id, state);
      // A failed load is not cached, so a later call can try again.
      state.catch(() => cache.delete(id));
    }
    return state;
  };
}
