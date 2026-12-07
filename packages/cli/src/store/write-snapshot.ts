import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { GraphRef } from "@infrascan/mcp-tools";
import type { InformationalGraph } from "@infrascan/informational-serializer";
import type { ScanMetadata } from "@infrascan/sdk";
import {
  GRAPH_FILE,
  INFORMATIONAL_GRAPH_FILE,
  LocalStore,
  SNAPSHOT_FILE,
} from "./local-store";
import { SnapshotClaimedError, SnapshotWriteError } from "./errors";
import { isoSeconds, snapshotId } from "./names";

export { SnapshotClaimedError, SnapshotWriteError };

/** What a scan produces for a snapshot. */
export interface SnapshotContents {
  /** The accounts and regions scanned. */
  scans: ScanMetadata[];
  /** The visual (cytoscape) graph, written to graph.json for render. */
  graph: unknown;
  /** The informational graph, written to graph.informational.json for MCP. */
  informational: InformationalGraph;
}

export interface WrittenSnapshot {
  ref: GraphRef;
  /** The committed snapshot's directory. */
  directory: string;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * writeSnapshot
 *
 * Scans into a new snapshot of `environment`, following the store's write
 * protocol:
 *
 * 1. Reads the start time once, in UTC: it sets both the id and startedAt.
 * 2. Claims the id by creating its snapshot directory, failing before any API
 *    call when a scan of the environment started in the same second.
 * 3. Calls `produce` with a new temp directory for the raw scan data, which
 *    never enters the store.
 * 4. Writes graph.json and graph.informational.json into the snapshot.
 * 5. Commits: writes the manifest to a temp file and renames it to
 *    snapshot.json, which is atomic. Readers see the snapshot only from here.
 * 6. Deletes the temp scan directory.
 *
 * On failure the claimed directory is removed and the temp directory is kept,
 * its path on the thrown SnapshotWriteError.
 */
export async function writeSnapshot(
  store: LocalStore,
  environment: string,
  produce: (scanDirectory: string) => Promise<SnapshotContents>,
  now: () => Date = () => new Date(),
): Promise<WrittenSnapshot> {
  const startedAt = now();
  const id = snapshotId(environment, startedAt);

  await store.initialise();
  await mkdir(store.snapshotsDirectory(environment), { recursive: true });
  const directory = store.snapshotDirectory(id);
  try {
    await mkdir(directory);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "EEXIST") {
      throw new SnapshotClaimedError(
        `A scan of ${environment} started in the same second, so snapshot ${id} is taken. Try again.`,
      );
    }
    throw err;
  }

  const scanDirectory = await mkdtemp(join(tmpdir(), "infrascan-scan-"));
  let ref: GraphRef;
  try {
    const { scans, graph, informational } = await produce(scanDirectory);
    await writeFile(join(directory, GRAPH_FILE), JSON.stringify(graph));
    await writeFile(
      join(directory, INFORMATIONAL_GRAPH_FILE),
      JSON.stringify(informational),
    );
    ref = {
      id,
      environment,
      startedAt: isoSeconds(startedAt),
      completedAt: isoSeconds(now()),
      scans,
    };
    const pending = join(directory, `.${SNAPSHOT_FILE}.tmp`);
    await writeFile(pending, `${JSON.stringify(ref, null, 2)}\n`);
    await rename(pending, join(directory, SNAPSHOT_FILE));
  } catch (err) {
    await rm(directory, { recursive: true, force: true }).catch(() => {});
    throw new SnapshotWriteError(
      `${errorMessage(err)} (raw scan data kept in ${scanDirectory})`,
      scanDirectory,
      err,
    );
  }

  await rm(scanDirectory, { recursive: true, force: true });
  return { ref, directory };
}
