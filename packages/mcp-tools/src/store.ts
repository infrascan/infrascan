import type { InformationalGraph } from "@infrascan/informational-serializer";
import type { ScanMetadata } from "@infrascan/shared-types";
import { recent } from "./cache";
import type { GraphSelector } from "./tools/graph-input";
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

/**
 * Thrown when a tool call's graph cannot be resolved. Tool handlers let it
 * propagate: the MCP server returns its message to the model as a tool error.
 */
export class GraphResolutionError extends Error {
  override name = "GraphResolutionError";
}

/**
 * How many graphs' ScanStates a resolver keeps unless told otherwise. A view
 * gets a new id with every change and every scan, so a server that runs for
 * days would otherwise keep every build of every view it ever read.
 */
export const DEFAULT_MAX_STATES = 16;

export interface StateResolverOptions {
  /**
   * The most graphs whose ScanState is kept at once. Past it, the graph read
   * longest ago is dropped, and built again if it is read again.
   */
  maxStates?: number;
}

/**
 * createStateResolver
 *
 * The glue between a GraphStore and the query tools: resolves the graph a
 * tool call names to its ScanState, building each graph's ScanState once
 * while it is among the `maxStates` last read.
 * A snapshot or pinned view is named by its id. A view named by environment
 * and name resolves, on every call, to the id list_graphs gives it now. Ids
 * name immutable contents, so caching by id is always correct.
 */
export function createStateResolver(
  store: GraphStore,
  { maxStates = DEFAULT_MAX_STATES }: StateResolverOptions = {},
): ResolveState {
  // A failed load is not kept, so a later call can try again.
  const remember = recent<ScanState>(maxStates);

  async function load(graph: GraphSelector, id: string): Promise<ScanState> {
    const found = await store.get(id);
    if (found != null) return buildScanState(found);
    throw new GraphResolutionError(
      graph.type === "pinned_view"
        ? `No view with id ${id}: the view has changed, or the environment was scanned again, since that id was listed. To follow the view's latest version, pass { "type": "view", "environment": ..., "name": ... }, or call list_graphs for the current ids.`
        : `No snapshot with id ${id}. Call list_graphs for the available ids.`,
    );
  }

  async function idOf(graph: GraphSelector): Promise<string> {
    if (graph.type !== "view") return graph.id;
    const refs = await store.list();
    if (!refs.some((ref) => ref.environment === graph.environment)) {
      // The same errors as the view tools give for an unknown environment.
      if (refs.length === 0) {
        throw new GraphResolutionError("There are no graphs yet: scan first.");
      }
      const environments = [...new Set(refs.map((ref) => ref.environment))];
      throw new GraphResolutionError(
        `No environment named ${
          graph.environment
        }. The environments are: ${environments.sort().join(", ")}.`,
      );
    }
    const views = refs.filter(
      (ref) => ref.environment === graph.environment && ref.view != null,
    );
    const found = views.find((ref) => ref.view?.name === graph.name);
    if (found != null) return found.id;
    const names = views.map((ref) => ref.view?.name).sort();
    throw new GraphResolutionError(
      `${graph.environment} has no view named ${graph.name}. Its views are: ${
        names.length > 0 ? names.join(", ") : "none"
      }. Call list_graphs for the environments and their views.`,
    );
  }

  return async (graph) => {
    const id = await idOf(graph);
    return remember(id, () => load(graph, id));
  };
}
