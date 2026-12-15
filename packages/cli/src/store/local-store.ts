import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import type { GraphRef, GraphStore, View } from "@infrascan/mcp-tools";
import type { InformationalGraph } from "@infrascan/informational-serializer";
import type { CytoscapeGraph } from "@infrascan/cytoscape-serializer";
import { type EnvironmentFile, validateEnvironmentFile } from "../config";
import { GRAPH_FILE, INFORMATIONAL_GRAPH_FILE } from "../state";
import { EnvironmentExistsError, errorMessage } from "../errors";
import { validateViewsFile } from "./views";
import {
  assertEnvironmentName,
  environmentOfSnapshot,
  isEnvironmentName,
} from "./names";

/** Where the store lives unless --store names another. */
export const DEFAULT_STORE = join(homedir(), ".infrascan", "store");

/** The default store's path as help text shows it. */
export const DEFAULT_STORE_LABEL = "~/.infrascan/store";

/** The newest store layout this build reads and writes. */
export const STORE_VERSION = 1;

export const STORE_FILE = "store.json";
export const ENVIRONMENT_FILE = "environment.json";
export const VIEWS_FILE = "views.json";
export const SNAPSHOTS_DIRECTORY = "snapshots";
export const SNAPSHOT_FILE = "snapshot.json";

/** What the store root holds when it is opened. */
export type RootState = "missing" | "empty" | "store";

function isMissing(err: unknown): boolean {
  return (err as NodeJS.ErrnoException)?.code === "ENOENT";
}

function isExisting(err: unknown): boolean {
  return (err as NodeJS.ErrnoException)?.code === "EEXIST";
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8"));
}

/** Directory entries which are directories, by name. */
async function subdirectories(path: string): Promise<string[]> {
  const entries = await readdir(path, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((e) => e.name);
}

/** The problem with a manifest read from `<environment>/snapshots/<id>`, or undefined when it matches. */
function manifestProblem(
  manifest: unknown,
  id: string,
  environment: string,
): string | undefined {
  const ref = manifest as Partial<GraphRef> | null;
  if (ref == null || typeof ref !== "object") return "it is not an object";
  if (ref.id !== id) {
    return `its id is ${JSON.stringify(ref.id)}, not its folder name ${id}`;
  }
  if (ref.environment !== environment) {
    return `its environment is ${JSON.stringify(
      ref.environment,
    )}, not its environment folder ${environment}`;
  }
  const hasScans = Array.isArray(ref.scans);
  if (
    typeof ref.startedAt !== "string" ||
    typeof ref.completedAt !== "string" ||
    !hasScans
  ) {
    return "it is missing startedAt, completedAt or scans";
  }
  return undefined;
}

/**
 * LocalStore
 *
 * The local graph store: a directory of environments, each holding its
 * environment.json and a snapshots folder of immutable snapshots.
 *
 * ```
 * <root>/
 *   store.json                     { "version": 1 }
 *   <environment>/
 *     environment.json             { "name", "accounts" }
 *     views.json                   optional: { "views" } of the latest snapshot
 *     snapshots/<environment>-YYYYMMDDHHMMSS/
 *       snapshot.json              manifest, written last
 *       graph.json                 cytoscape graph, for render
 *       graph.informational.json   informational graph, for MCP
 * ```
 *
 * Reads never create files and only trust snapshots whose manifest matches
 * their folders. A root that does not exist, or is empty, is an empty store;
 * one with other files and no store.json is refused.
 */
export class LocalStore implements GraphStore {
  readonly root: string;

  readonly #warn: (message: string) => void;

  /**
   * The manifests of each environment's committed snapshots, by id, as last
   * listed. A committed snapshot never changes, so its manifest is read
   * once: listing an environment again reads its snapshots folder, and only
   * the manifests of snapshots it has not listed before.
   */
  readonly #manifests = new Map<string, Map<string, GraphRef>>();

  /**
   * `warn` reports skipped snapshots. It defaults to stderr, because stdout
   * carries the MCP protocol when the store is served.
   */
  constructor(
    root: string = DEFAULT_STORE,
    warn: (message: string) => void = (message) => console.error(message),
  ) {
    this.root = resolve(root);
    this.#warn = warn;
  }

  environmentDirectory(environment: string): string {
    assertEnvironmentName(environment);
    return join(this.root, environment);
  }

  snapshotsDirectory(environment: string): string {
    return join(this.environmentDirectory(environment), SNAPSHOTS_DIRECTORY);
  }

  snapshotDirectory(id: string): string {
    const environment = environmentOfSnapshot(id);
    if (environment == null) {
      throw new Error(`${JSON.stringify(id)} is not a snapshot id.`);
    }
    return join(this.snapshotsDirectory(environment), id);
  }

  /**
   * What the root holds, refusing a directory which is not an Infrascan store
   * and a store written by a newer Infrascan.
   */
  async check(): Promise<RootState> {
    try {
      const rootStats = await stat(this.root);
      const isDirectory = rootStats.isDirectory();
      if (!isDirectory) {
        throw new Error(`${this.root} is not a directory.`);
      }
    } catch (err) {
      const rootMissing = isMissing(err);
      if (rootMissing) return "missing";
      throw err;
    }

    let marker: unknown;
    try {
      marker = await readJson(join(this.root, STORE_FILE));
    } catch (err) {
      const markerMissing = isMissing(err);
      if (!markerMissing) {
        throw new Error(
          `Could not read ${join(this.root, STORE_FILE)}: ${errorMessage(err)}`,
        );
      }
      const names = await readdir(this.root);
      const entries = names.filter((name) => !name.startsWith("."));
      if (entries.length === 0) return "empty";
      throw new Error(
        `${this.root} is not an Infrascan store: it holds other files and no ${STORE_FILE}. Pass --store a new or empty directory.`,
      );
    }

    const { version } = (marker ?? {}) as { version?: unknown };
    const isWholeNumber = Number.isInteger(version);
    if (typeof version !== "number" || !isWholeNumber) {
      throw new Error(
        `${join(
          this.root,
          STORE_FILE,
        )} is not an Infrascan store marker: expected { "version": ${STORE_VERSION} }.`,
      );
    }
    if (version > STORE_VERSION) {
      throw new Error(
        `${this.root} is a version ${version} store, but this Infrascan reads up to version ${STORE_VERSION}. Upgrade Infrascan to use it.`,
      );
    }
    return "store";
  }

  /**
   * Creates the root (mode 0700, as graph nodes carry resource configuration)
   * and its store.json, unless the root is already a store.
   */
  async initialise(): Promise<void> {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const state = await this.check();
    if (state === "store") return;
    try {
      await writeFile(
        join(this.root, STORE_FILE),
        `${JSON.stringify({ version: STORE_VERSION })}\n`,
        { flag: "wx" },
      );
    } catch (err) {
      // Another writer created it first.
      const markerExists = isExisting(err);
      if (!markerExists) throw err;
      await this.check();
    }
  }

  /** The environment's environment.json, or undefined when it has none. */
  async readEnvironment(
    environment: string,
  ): Promise<EnvironmentFile | undefined> {
    const path = join(this.environmentDirectory(environment), ENVIRONMENT_FILE);
    const state = await this.check();
    if (state !== "store") return undefined;
    let file: EnvironmentFile;
    try {
      file = validateEnvironmentFile(await readJson(path));
    } catch (err) {
      const fileMissing = isMissing(err);
      if (fileMissing) return undefined;
      throw new Error(`Could not read ${path}: ${errorMessage(err)}`);
    }
    if (file.name !== environment) {
      throw new Error(
        `${path} names the environment ${JSON.stringify(
          file.name,
        )}, but its folder is ${environment}. Make them match to scan it.`,
      );
    }
    return file;
  }

  /**
   * The views in the environment's views.json, or none when it has none.
   * Throws an error naming the file and every problem when it is invalid.
   */
  async readViews(environment: string): Promise<View[]> {
    const path = join(this.environmentDirectory(environment), VIEWS_FILE);
    let file: unknown;
    try {
      file = await readJson(path);
    } catch (err) {
      const fileMissing = isMissing(err);
      if (fileMissing) return [];
      throw new Error(`Could not read ${path}: ${errorMessage(err)}`);
    }
    try {
      return validateViewsFile(file);
    } catch (err) {
      throw new Error(`${path} is invalid:\n${errorMessage(err)}`);
    }
  }

  /**
   * Replaces the environment's views.json. A reader sees the old file or the
   * new one, never part of either: it is written beside it, then renamed.
   */
  async writeViews(environment: string, views: View[]): Promise<void> {
    const path = join(this.environmentDirectory(environment), VIEWS_FILE);
    const written = `${path}.${process.pid}.tmp`;
    await writeFile(written, `${JSON.stringify({ views }, null, 2)}\n`);
    await rename(written, path);
  }

  /**
   * Writes a new environment's environment.json, creating the store on its
   * first write. Never overwrites: throws EnvironmentExistsError when the
   * environment already has one.
   */
  async createEnvironment(file: EnvironmentFile): Promise<void> {
    const directory = this.environmentDirectory(file.name);
    await this.initialise();
    await mkdir(directory, { recursive: true });
    try {
      await writeFile(
        join(directory, ENVIRONMENT_FILE),
        `${JSON.stringify(file, null, 2)}\n`,
        { flag: "wx" },
      );
    } catch (err) {
      const fileExists = isExisting(err);
      if (fileExists) {
        throw new EnvironmentExistsError(
          `The environment ${file.name} already exists in ${this.root}.`,
        );
      }
      throw err;
    }
  }

  /** The names of the store's environments, sorted. */
  async listEnvironments(): Promise<string[]> {
    const state = await this.check();
    if (state !== "store") return [];
    const directories = await subdirectories(this.root);
    return directories
      .filter(isEnvironmentName)
      .sort((a, b) => a.localeCompare(b));
  }

  /** Whether the store has a folder for the environment. */
  async hasEnvironment(environment: string): Promise<boolean> {
    const directory = this.environmentDirectory(environment);
    const state = await this.check();
    if (state !== "store") return false;
    try {
      const directoryStats = await stat(directory);
      return directoryStats.isDirectory();
    } catch (err) {
      const directoryMissing = isMissing(err);
      if (directoryMissing) return false;
      throw err;
    }
  }

  /**
   * How many snapshot folders the environment holds, committed or not: an
   * uncommitted one may belong to a scan which is still running.
   */
  async countSnapshotFolders(environment: string): Promise<number> {
    const directory = this.snapshotsDirectory(environment);
    const state = await this.check();
    if (state !== "store") return 0;
    try {
      const ids = await subdirectories(directory);
      return ids.filter((id) => environmentOfSnapshot(id) === environment)
        .length;
    } catch (err) {
      const directoryMissing = isMissing(err);
      if (directoryMissing) return 0;
      throw err;
    }
  }

  /** Deletes the environment's folder: its environment.json and every snapshot. */
  async removeEnvironment(environment: string): Promise<void> {
    const directory = this.environmentDirectory(environment);
    const state = await this.check();
    if (state !== "store") return;
    await rm(directory, { recursive: true, force: true });
  }

  async list(): Promise<GraphRef[]> {
    const environments = await this.listEnvironments();
    const refs = await Promise.all(
      environments.map((environment) => this.#listEnvironment(environment)),
    );
    return refs.flat();
  }

  /** The committed snapshots of one environment, oldest first. */
  async listSnapshots(environment: string): Promise<GraphRef[]> {
    assertEnvironmentName(environment);
    const state = await this.check();
    if (state !== "store") return [];
    return this.#listEnvironment(environment);
  }

  /** The environment's newest committed snapshot, or undefined when it has none. */
  async latestSnapshot(environment: string): Promise<GraphRef | undefined> {
    const snapshots = await this.listSnapshots(environment);
    return snapshots.at(-1);
  }

  /**
   * The committed snapshots of one environment, oldest first: ids end in their
   * fixed-width start time, so they sort by it. Uncommitted snapshots are
   * skipped silently (their scan is running, or failed), corrupt ones with a
   * warning.
   */
  async #listEnvironment(environment: string): Promise<GraphRef[]> {
    let ids: string[];
    try {
      ids = await subdirectories(this.snapshotsDirectory(environment));
    } catch (err) {
      const directoryMissing = isMissing(err);
      if (!directoryMissing) throw err;
      this.#manifests.delete(environment);
      return [];
    }
    const known = this.#manifests.get(environment);
    const refs = await Promise.all(
      ids
        .filter((id) => environmentOfSnapshot(id) === environment)
        .sort((a, b) => a.localeCompare(b))
        .map(
          (id) =>
            known?.get(id) ??
            this.#readManifest(id).catch((err: unknown) => {
              this.#warn(`Skipping snapshot ${id}: ${errorMessage(err)}`);
              return undefined;
            }),
        ),
    );
    const committed = refs.filter((ref): ref is GraphRef => ref != null);
    // Kept as listed now, so a snapshot deleted since is forgotten.
    this.#manifests.set(
      environment,
      new Map(committed.map((ref) => [ref.id, ref])),
    );
    // Copies, so a caller changing a manifest does not change the one kept.
    return committed.map((ref) => ({ ...ref }));
  }

  /**
   * A snapshot's manifest, or undefined when it has none: the id is not a
   * snapshot id, or the snapshot is not committed. Throws when the manifest is
   * unreadable or does not match its folders.
   */
  async #readManifest(id: string): Promise<GraphRef | undefined> {
    const environment = environmentOfSnapshot(id);
    if (environment == null) return undefined;
    const path = join(this.snapshotDirectory(id), SNAPSHOT_FILE);
    let manifest: unknown;
    try {
      manifest = await readJson(path);
    } catch (err) {
      const manifestMissing = isMissing(err);
      if (manifestMissing) return undefined;
      throw new Error(`Could not read ${path}: ${errorMessage(err)}`);
    }
    const problem = manifestProblem(manifest, id, environment);
    if (problem != null) throw new Error(`${path} is corrupt: ${problem}.`);
    return manifest as GraphRef;
  }

  /**
   * A file of a committed snapshot, parsed and checked by `isValid`; or
   * undefined when there is no committed snapshot with that id.
   */
  async #readSnapshotFile(
    id: string,
    file: string,
    isValid: (value: unknown) => boolean,
    expected: string,
  ): Promise<unknown> {
    const state = await this.check();
    if (state !== "store") return undefined;
    const manifest = await this.#readManifest(id);
    if (manifest == null) return undefined;
    const path = join(this.snapshotDirectory(id), file);
    let value: unknown;
    try {
      value = await readJson(path);
    } catch (err) {
      throw new Error(`Could not read ${path}: ${errorMessage(err)}`);
    }
    const valid = isValid(value);
    if (!valid) throw new Error(`${path} is not ${expected}.`);
    return value;
  }

  async get(id: string): Promise<InformationalGraph | undefined> {
    return (await this.#readSnapshotFile(
      id,
      INFORMATIONAL_GRAPH_FILE,
      (graph) => {
        const { nodes, edges } = (graph ?? {}) as Partial<InformationalGraph>;
        return Array.isArray(nodes) && Array.isArray(edges);
      },
      "an informational graph: expected { nodes, edges }",
    )) as InformationalGraph | undefined;
  }

  /**
   * A snapshot's visual (cytoscape) graph, its graph.json, for render; or
   * undefined when there is no committed snapshot with that id.
   */
  async getVisualGraph(id: string): Promise<CytoscapeGraph[] | undefined> {
    return (await this.#readSnapshotFile(
      id,
      GRAPH_FILE,
      Array.isArray,
      "a visual graph: expected a list of nodes and edges",
    )) as CytoscapeGraph[] | undefined;
  }
}
