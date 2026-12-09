/**
 * Naming rules for the local store. Environment names and snapshot ids become
 * folder names, and snapshot ids come from the model, so both are validated
 * before any path is built from them.
 */

/** Lowercase, so `Prod` and `prod` cannot be one folder on a case-insensitive filesystem. */
export const ENVIRONMENT_PATTERN = /^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?$/;

/** The fixed `-YYYYMMDDHHMMSS` suffix of a snapshot id. */
const SNAPSHOT_SUFFIX = /-(\d{14})$/;

export function isEnvironmentName(name: string): boolean {
  return ENVIRONMENT_PATTERN.test(name);
}

export const ENVIRONMENT_RULE =
  "1 to 64 lowercase letters, digits and hyphens, starting and ending with a letter or digit, e.g. staging-eu";

/** Throws a message naming the rule when `name` is not a valid environment name. */
export function assertEnvironmentName(name: string): void {
  const valid = isEnvironmentName(name);
  if (!valid) {
    throw new Error(
      `${JSON.stringify(
        name,
      )} is not a valid environment name: use ${ENVIRONMENT_RULE}.`,
    );
  }
}

/**
 * The environment a snapshot id belongs to, or undefined when the id is not
 * `<environment>-YYYYMMDDHHMMSS`. Stripping the fixed-width suffix gives the
 * environment, so hyphens in environment names are safe.
 */
export function environmentOfSnapshot(id: string): string | undefined {
  const hasSuffix = SNAPSHOT_SUFFIX.test(id);
  if (!hasSuffix) return undefined;
  const environment = id.slice(0, -15);
  return isEnvironmentName(environment) ? environment : undefined;
}

/** An instant to the second, ISO 8601 in UTC, e.g. 2026-12-05T14:30:12Z. */
export function isoSeconds(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** The snapshot id of a scan of `environment` started at `startedAt`. */
export function snapshotId(environment: string, startedAt: Date): string {
  return `${environment}-${isoSeconds(startedAt).replace(/\D/g, "")}`;
}
