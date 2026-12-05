import type { InformationalGraph } from "@infrascan/informational-serializer";
import { buildScanState, type ScanState } from "../tools/state";
import type { StateProvider } from "./types";

/**
 * StaticStateProvider
 *
 * Serves one graph, resolved before the server starts (e.g. read from the
 * file named on the command line), for the life of the server. The ScanState
 * is built once, at construction.
 */
export class StaticStateProvider implements StateProvider {
  readonly #state: ScanState;

  public constructor(graph: InformationalGraph) {
    this.#state = buildScanState(graph);
  }

  public getState(): ScanState {
    return this.#state;
  }
}
