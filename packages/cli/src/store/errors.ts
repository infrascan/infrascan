/* eslint-disable max-classes-per-file -- one module for the store's error types */
/** Thrown by LocalStore.createEnvironment when the environment already has an environment.json. */
export class EnvironmentExistsError extends Error {
  override name = "EnvironmentExistsError";
}

/**
 * Thrown when a scan or its commit fails after the snapshot id was claimed.
 * The raw scan data is kept in `scanDirectory` for debugging.
 */
export class SnapshotWriteError extends Error {
  override name = "SnapshotWriteError";

  readonly scanDirectory: string;

  constructor(message: string, scanDirectory: string, cause: unknown) {
    super(message, { cause });
    this.scanDirectory = scanDirectory;
  }
}

/** Thrown when a scan of the environment started in the same second. */
export class SnapshotClaimedError extends Error {
  override name = "SnapshotClaimedError";
}
