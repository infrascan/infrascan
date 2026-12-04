import type Infrascan from "@infrascan/sdk";
import type { Logger, ScanMetadata, ScanProgressEvent } from "@infrascan/sdk";
import type { Connector } from "@infrascan/shared-types";
import { serializeGraph as serializeVisualGraph } from "@infrascan/cytoscape-serializer";
import { serializeGraph as serializeInformationalGraph } from "@infrascan/informational-serializer";
import type { InformationalGraph } from "@infrascan/informational-serializer";
import type { Account } from "./accounts";
import { resolveCredentialProvider } from "./credentials";

/**
 * Progress through {@link scanEnvironment}: the SDK's {@link ScanProgressEvent}s for each account, with events marking
 * where each account's scan starts and where the graph is built.
 */
export type ScanEnvironmentEvent =
  | ScanProgressEvent
  | {
      /** Emitted before the account's credentials are used, so its id isn't known yet. */
      type: "account-scan-start";
      account: Account;
      accountIndex: number;
      accountCount: number;
    }
  | { type: "scan-complete"; metadata: ScanMetadata[] }
  | { type: "graph-start" }
  | { type: "graph-complete"; nodeCount: number; edgeCount: number };

export type ScanEnvironmentOptions = {
  /**
   * Receives everything the SDK and scanners log. Required, so nothing reaches stdout by default: the SDK falls back
   * to `console`, and stdout may be carrying a protocol, or a progress display.
   */
  logger: Logger;
  onProgress?: (event: ScanEnvironmentEvent) => void;
  /** Stops the scan or graph build at its next step, rejecting with the signal's reason. */
  signal?: AbortSignal;
  /** Session name used when assuming an account's role. */
  roleSessionName?: string;
};

export type ScanEnvironmentResult = {
  /** One entry per account, in the order given. */
  metadata: ScanMetadata[];
  /** A cytoscape graph, for `infrascan render`. */
  visual: ReturnType<typeof serializeVisualGraph>;
  informational: InformationalGraph;
};

/**
 * The parts of the SDK client {@link scanEnvironment} uses.
 */
export type ScanEnvironmentClient = Pick<
  Infrascan,
  "performScan" | "generateGraph"
>;

/**
 * Scans each account in turn into `connector`, then builds one visual and one informational graph covering all of
 * them. Accounts are scanned one at a time, so progress reads in order and API rate limits are shared by one scan.
 *
 * Doesn't prompt, print or write files of its own: callers render `onProgress` and persist the result as they need.
 * The first failure rejects, leaving whatever state was already written in `connector`.
 */
export async function scanEnvironment(
  client: ScanEnvironmentClient,
  accounts: Account[],
  connector: Connector,
  {
    logger,
    onProgress = () => {},
    signal,
    roleSessionName,
  }: ScanEnvironmentOptions,
): Promise<ScanEnvironmentResult> {
  const metadata: ScanMetadata[] = [];
  for (const [accountIndex, account] of accounts.entries()) {
    signal?.throwIfAborted();
    onProgress({
      type: "account-scan-start",
      account,
      accountIndex,
      accountCount: accounts.length,
    });
    const { credentialSource, defaultRegion, regions } = account;
    metadata.push(
      await client.performScan(
        resolveCredentialProvider(credentialSource, roleSessionName),
        connector,
        { regions, defaultRegion, logger, signal, onProgress },
      ),
    );
  }
  onProgress({ type: "scan-complete", metadata });

  onProgress({ type: "graph-start" });
  const graphs = await client.generateGraph(
    metadata,
    connector,
    (graph) => ({
      visual: serializeVisualGraph(graph),
      informational: serializeInformationalGraph(graph),
    }),
    { logger, signal },
  );
  onProgress({
    type: "graph-complete",
    nodeCount: graphs.informational.nodes.length,
    edgeCount: graphs.informational.edges.length,
  });
  return { metadata, ...graphs };
}
