import { CloudWatchLogsClient } from "@aws-sdk/client-cloudwatch-logs";
import type { AwsCredentialIdentityProvider } from "@aws-sdk/types";
import { resolveClientRetryOptions } from "@infrascan/core";
import type { AwsContext, ClientRetryConfig } from "@infrascan/shared-types";
import debug from "debug";

const clientDebug = debug("cloudwatch-logs:client");

export function getClient(
  credentials: AwsCredentialIdentityProvider,
  context: AwsContext,
  retryConfig?: ClientRetryConfig,
): CloudWatchLogsClient {
  clientDebug("Creating instance with context", context);
  return new CloudWatchLogsClient({
    credentials,
    region: context.region,
    ...resolveClientRetryOptions(retryConfig),
  });
}
