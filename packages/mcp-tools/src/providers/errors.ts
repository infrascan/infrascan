/**
 * UnknownEnvironmentError
 *
 * Thrown by a StateProvider asked for an environment it does not serve. The
 * message reaches the model as a tool error, so it names the environments
 * that are available.
 */
export class UnknownEnvironmentError extends Error {
  public constructor(public readonly environment: string, available: string[]) {
    super(
      `No environment "${environment}". ${
        available.length > 0
          ? `Available environments: ${available.join(", ")}.`
          : "No environments are available."
      } Use list_environments for detail, or omit environment for the default.`,
    );
    this.name = "UnknownEnvironmentError";
  }
}
