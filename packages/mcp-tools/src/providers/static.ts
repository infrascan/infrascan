import type { InformationalGraph } from "@infrascan/informational-serializer";
import { buildScanState, type ScanState } from "../tools/state";
import { UnknownEnvironmentError } from "./errors";
import type { Environment, StateProvider } from "./types";

/** The environment a StaticStateProvider serves when not given one. */
export const DEFAULT_STATIC_ENVIRONMENT: Environment = {
  id: "default",
  description: "The scanned infrastructure graph.",
};

/**
 * StaticStateProvider
 *
 * Serves one graph, resolved before the server starts (e.g. read from the
 * file named on the command line), for the life of the server, as a single
 * environment that is also the default. The ScanState is built once, at
 * construction.
 */
export class StaticStateProvider implements StateProvider {
  readonly #state: ScanState;

  readonly #environment: Environment;

  public constructor(
    graph: InformationalGraph,
    environment: Omit<Environment, "isDefault"> = DEFAULT_STATIC_ENVIRONMENT,
  ) {
    this.#state = buildScanState(graph);
    this.#environment = { ...environment, isDefault: true };
  }

  public listEnvironments(): Environment[] {
    return [{ ...this.#environment }];
  }

  public getState(environment?: string): ScanState {
    if (environment != null && environment !== this.#environment.id) {
      throw new UnknownEnvironmentError(environment, [this.#environment.id]);
    }
    return this.#state;
  }
}
