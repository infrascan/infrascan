import { ACMClient } from "@aws-sdk/client-acm";
import type {
  AwsCredentialIdentityProvider,
  RetryStrategy,
  RetryStrategyV2,
} from "@aws-sdk/types";
import type { AwsContext } from "@infrascan/shared-types";
import debug from "debug";

const clientDebug = debug("acm:client");

export function getClient(
  credentials: AwsCredentialIdentityProvider,
  context: AwsContext,
  retryStrategy?: RetryStrategy | RetryStrategyV2,
): ACMClient {
  clientDebug("Creating instance with context", context);
  return new ACMClient({ credentials, region: context.region, retryStrategy });
}
