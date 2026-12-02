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

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
