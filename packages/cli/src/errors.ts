/* eslint-disable max-classes-per-file -- one module for the CLI's error types */

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

const USAGE_ERROR = "QuickstartUsageError";

/**
 * An error caused by how the command was invoked, which is reported without a stack trace.
 */
export function usageError(message: string): Error {
  const err = new Error(message);
  err.name = USAGE_ERROR;
  return err;
}

export function isUsageError(err: unknown): err is Error {
  return err instanceof Error && err.name === USAGE_ERROR;
}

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
