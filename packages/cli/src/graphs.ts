import type Infrascan from "@infrascan/sdk";
import type { Logger, ScanMetadata } from "@infrascan/sdk";
import type { Connector } from "@infrascan/shared-types";
import { serializeGraph as serializeVisualGraph } from "@infrascan/cytoscape-serializer";
import { serializeGraph as serializeInformationalGraph } from "@infrascan/informational-serializer";
import type { SnapshotContents } from "./store/write-snapshot";

/**
 * Builds both graphs of a scan in one pass: the visual (cytoscape) graph for render, and the informational graph for
 * MCP. Together with the scan metadata, they are a snapshot's contents.
 */
export async function buildSnapshotContents(
  infrascanClient: Infrascan,
  scans: ScanMetadata[],
  connector: Connector,
  logger?: Logger,
): Promise<SnapshotContents> {
  const { graph, informational } = await infrascanClient.generateGraph(
    scans,
    connector,
    (built) => ({
      graph: serializeVisualGraph(built),
      informational: serializeInformationalGraph(built),
    }),
    logger != null ? { logger } : undefined,
  );
  return { scans, graph, informational };
}
