import type { ScanState } from "../tools/state";

/**
 * StateProvider
 *
 * Supplies the ScanState the MCP tools read. The server and every tool hold a
 * provider rather than a ScanState, and ask it for the state on each call, so
 * a provider decides where the graph comes from and when it changes: a graph
 * fixed at startup (StaticStateProvider), or one loaded from storage or
 * refreshed by a new scan.
 *
 * getState may return the state directly or a promise of it. A provider that
 * cannot produce the state should throw (or reject) with a message fit for the
 * model: a tool call that fails this way returns the message as a tool error.
 */
export interface StateProvider {
  getState(): ScanState | Promise<ScanState>;
}
