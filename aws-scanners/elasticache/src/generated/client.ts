import { ElastiCacheClient } from "@aws-sdk/client-elasticache";
import type {
  AwsCredentialIdentityProvider,
  RetryStrategy,
  RetryStrategyV2,
} from "@aws-sdk/types";
import type { AwsContext, AwsRetryConfig } from "@infrascan/shared-types";
import debug from "debug";

const clientDebug = debug("elasticache:client");

export function getClient(
  credentials: AwsCredentialIdentityProvider,
  context: AwsContext,
  retryStrategy?: RetryStrategy | RetryStrategyV2,
  retryConfig?: AwsRetryConfig,
): ElastiCacheClient {
  clientDebug("Creating instance with context", context);
  return new ElastiCacheClient({
    credentials,
    region: context.region,
    retryMode: retryConfig?.retryMode,
    maxAttempts: retryConfig?.maxAttempts,
    retryStrategy,
  });
}
