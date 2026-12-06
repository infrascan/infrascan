import { readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { GraphRef, GraphStore } from "@infrascan/mcp-tools";
import type { InformationalGraph } from "@infrascan/informational-serializer";
import type { ScanMetadata } from "@infrascan/sdk";
import { SCAN_METADATA_FILE } from "./state";

/** The environment a bare graph file's snapshot belongs to. */
export const FILE_ENVIRONMENT = "default";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function isMissing(err: unknown): boolean {
  return (err as NodeJS.ErrnoException)?.code === "ENOENT";
}

/**
 * Reads the informational graph, throwing a message naming the file when it
 * cannot be read or is not `{ nodes, edges }`.
 */
export async function readInformationalGraph(
  path: string,
): Promise<InformationalGraph> {
  let graph: Partial<InformationalGraph> | null;
  try {
    graph = JSON.parse(await readFile(path, "utf8"));
  } catch (err) {
    throw new Error(`Could not read ${path}: ${errorMessage(err)}`);
  }
  if (!Array.isArray(graph?.nodes) || !Array.isArray(graph?.edges)) {
    throw new Error(
      `${path} is not an informational graph: expected { nodes, edges }. Create one with: infrascan graph --serializer informational`,
    );
  }
  return graph as InformationalGraph;
}

function isScanMetadata(value: unknown): value is ScanMetadata {
  const metadata = value as Partial<ScanMetadata> | null;
  return (
    typeof metadata?.account === "string" &&
    typeof metadata.defaultRegion === "string" &&
    Array.isArray(metadata.regions) &&
    metadata.regions.every((region) => typeof region === "string")
  );
}

/**
 * The accounts and regions scanned, from the metadata.json that `scan` writes
 * next to the graph when the graph is built in the scan's state directory.
 * Other graph files, such as quickstart's, have none: their scope is unknown.
 */
async function readScans(graphPath: string): Promise<ScanMetadata[]> {
  try {
    const metadata: unknown = JSON.parse(
      await readFile(join(dirname(graphPath), SCAN_METADATA_FILE), "utf8"),
    );
    return Array.isArray(metadata) && metadata.every(isScanMetadata)
      ? metadata
      : [];
  } catch {
    return [];
  }
}

/** YYYYMMDDHHMMSS in UTC. */
function compactUtc(date: Date): string {
  return date.toISOString().replace(/\D/g, "").slice(0, 14);
}

/**
 * createFileGraphStore
 *
 * A GraphStore over one informational graph file, as `infrascan mcp --input`
 * serves it. It holds one snapshot while the file exists, and none while it
 * does not.
 *
 * Snapshot ids must name contents that never change, so the id comes from the
 * file's modification time, `default-YYYYMMDDHHMMSS` in UTC. Writing a new
 * graph to the file makes a new snapshot, which the server picks up on its
 * next call. A bare file records no scan times, so the manifest's startedAt
 * and completedAt are both its modification time.
 */
export function createFileGraphStore(path: string): GraphStore {
  const graphPath = resolve(path);

  async function current(): Promise<GraphRef | undefined> {
    let modified: Date;
    try {
      modified = (await stat(graphPath)).mtime;
    } catch (err) {
      if (isMissing(err)) return undefined;
      throw new Error(`Could not read ${graphPath}: ${errorMessage(err)}`);
    }
    const time = new Date(Math.floor(modified.getTime() / 1000) * 1000);
    return {
      id: `${FILE_ENVIRONMENT}-${compactUtc(time)}`,
      environment: FILE_ENVIRONMENT,
      startedAt: time.toISOString(),
      completedAt: time.toISOString(),
      scans: await readScans(graphPath),
    };
  }

  return {
    async list() {
      const ref = await current();
      return ref == null ? [] : [ref];
    },
    async get(id) {
      const ref = await current();
      if (ref?.id !== id) return undefined;
      return readInformationalGraph(graphPath);
    },
  };
}
