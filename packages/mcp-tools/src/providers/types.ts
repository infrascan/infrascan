import type { ScanState } from "../tools/state";

/**
 * Environment
 *
 * One graph a provider can serve, e.g. production or staging, or one account
 * or region scanned separately. The model picks one by id.
 */
export interface Environment {
  /** Passed to getState to select this environment, e.g. "production". */
  id: string;
  /** A human-readable name, when it differs from the id. */
  name?: string;
  /** What the environment covers, to help the model choose between them. */
  description?: string;
  /**
   * Whether getState returns this environment when none is selected. Exactly
   * one environment a provider lists should be the default.
   */
  isDefault?: boolean;
}

/**
 * StateProvider
 *
 * Supplies the ScanState the MCP tools read. The server and every tool hold a
 * provider rather than a ScanState, and ask it for the state on each call, so
 * a provider decides where the graph comes from and when it changes: a graph
 * fixed at startup (StaticStateProvider), or one loaded from storage or
 * refreshed by a new scan.
 *
 * A provider can serve several environments, each its own graph. The model
 * lists them with the list_environments tool, and selects one by passing its
 * id as the environment argument of any other tool; the tool passes that
 * selection to getState.
 *
 * Either method may return its value directly or a promise of it. A provider
 * that cannot produce the state should throw (or reject) with a message fit
 * for the model: a tool call that fails this way returns the message as a
 * tool error. Throw UnknownEnvironmentError for an environment it does not
 * serve.
 */
export interface StateProvider {
  /** The environments this provider serves. */
  listEnvironments(): Environment[] | Promise<Environment[]>;
  /**
   * The state of the selected environment.
   *
   * @param environment The id of an environment from listEnvironments, or
   * undefined for the default environment.
   */
  getState(environment?: string): ScanState | Promise<ScanState>;
}
