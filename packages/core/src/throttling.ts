import type { Logger } from "@infrascan/shared-types";

// The error names the AWS SDK classes as throttling, as listed in @smithy/core's retry module.
const THROTTLING_ERROR_NAMES = new Set([
  "BandwidthLimitExceeded",
  "EC2ThrottledException",
  "LimitExceededException",
  "PriorRequestNotComplete",
  "ProvisionedThroughputExceededException",
  "RequestLimitExceeded",
  "RequestThrottled",
  "RequestThrottledException",
  "SlowDown",
  "ThrottledException",
  "Throttling",
  "ThrottlingException",
  "TooManyRequestsException",
  "TransactionInProgressException",
]);

type MaybeAwsError = {
  name?: unknown;
  $metadata?: { httpStatusCode?: unknown };
  $retryable?: { throttling?: unknown };
};

/**
 * Whether an error thrown by an AWS SDK client means the call was throttled, using the same rules as the SDK.
 */
export function isThrottlingError(err: unknown): boolean {
  if (err == null || typeof err !== "object") {
    return false;
  }
  const { name, $metadata, $retryable } = err as MaybeAwsError;
  return (
    $metadata?.httpStatusCode === 429 ||
    (typeof name === "string" && THROTTLING_ERROR_NAMES.has(name)) ||
    $retryable?.throttling === true
  );
}

/**
 * How long to wait before each extra attempt at a call that's still throttled once the AWS SDK's own retries have
 * run out. AWS refills most API rate limits every second, so a pause of a few seconds lets the quota recover.
 */
export const THROTTLE_RECOVERY_DELAYS_MS: readonly number[] = [
  2_000, 5_000, 10_000,
];

export interface ThrottleRecoveryOptions {
  /** Names the call in log messages, e.g. `lambda:GetFunction in us-east-1`. */
  label: string;
  logger?: Logger;
  /** The pause before each extra attempt. Defaults to {@link THROTTLE_RECOVERY_DELAYS_MS}. */
  delaysMs?: readonly number[];
  /** Only for tests. */
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Calls `send`, and if it's throttled even after the AWS SDK's retries, waits and calls it again, once per entry in
 * `delaysMs`. Any other error, or a throttling error after the last attempt, is thrown to the caller.
 *
 * The SDK's retries back off for a few seconds at most, which a busy API can outlast. Without this, the getter would
 * give up on the call, and a paginated getter would drop every page after it.
 */
export async function withThrottleRecovery<T>(
  send: () => Promise<T>,
  options: ThrottleRecoveryOptions,
): Promise<T> {
  const {
    label,
    logger = console,
    delaysMs = THROTTLE_RECOVERY_DELAYS_MS,
    sleep = defaultSleep,
  } = options;
  for (let attempt = 0; ; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await send();
    } catch (err: unknown) {
      if (!isThrottlingError(err) || attempt >= delaysMs.length) {
        throw err;
      }
      const delay = delaysMs[attempt];
      logger.warn(
        `${label} is still throttled after the AWS SDK's retries. Waiting ${
          delay / 1000
        }s before trying again (${attempt + 1} of ${delaysMs.length}).`,
      );
      // eslint-disable-next-line no-await-in-loop
      await sleep(delay);
    }
  }
}
