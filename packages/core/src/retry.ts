import type {
  AwsRetryConfig,
  AwsRetryStrategy,
  ClientRetryConfig,
} from "@infrascan/shared-types";

/**
 * The retry options of an AWS SDK client's constructor, ready to spread into it.
 */
export type ClientRetryOptions = {
  retryStrategy?: AwsRetryStrategy;
  retryMode?: AwsRetryConfig["retryMode"];
  maxAttempts?: number;
};

function isRetryStrategy(
  retryConfig: ClientRetryConfig,
): retryConfig is AwsRetryStrategy {
  // A RetryStrategyV2 acquires tokens; a legacy RetryStrategy has retry(). Neither field is in AwsRetryConfig.
  const candidate = retryConfig as {
    acquireInitialRetryToken?: unknown;
    retry?: unknown;
  };
  return (
    typeof candidate.acquireInitialRetryToken === "function" ||
    typeof candidate.retry === "function"
  );
}

/**
 * Turns a scanner's `retryConfig` into retry options for its client's constructor:
 *
 * ```ts
 * new LambdaClient({ credentials, region, ...resolveClientRetryOptions(retryConfig) });
 * ```
 *
 * A strategy object is passed as `retryStrategy`, for the client to use as is. Settings are passed as `retryMode`
 * and `maxAttempts`, for the client to build its own strategy from; unset ones are left out, so the client resolves
 * them from `AWS_RETRY_MODE` / `AWS_MAX_ATTEMPTS`, the shared config file, then its defaults.
 */
export function resolveClientRetryOptions(
  retryConfig?: ClientRetryConfig,
): ClientRetryOptions {
  if (retryConfig == null) {
    return {};
  }
  if (isRetryStrategy(retryConfig)) {
    return { retryStrategy: retryConfig };
  }
  const { retryMode, maxAttempts } = retryConfig;
  return {
    ...(retryMode != null && { retryMode }),
    ...(maxAttempts != null && { maxAttempts }),
  };
}
