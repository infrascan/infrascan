import { SNSClient } from "@aws-sdk/client-sns";
import type { AwsCredentialIdentityProvider } from "@aws-sdk/types";
import { resolveClientRetryOptions } from "@infrascan/core";
import type { AwsContext, ClientRetryConfig } from "@infrascan/shared-types";
import debug from "debug";

const clientDebug = debug("sns:client");

export function getClient(
  credentials: AwsCredentialIdentityProvider,
  context: AwsContext,
  retryConfig?: ClientRetryConfig,
): SNSClient {
  clientDebug("Creating instance with context", context);
  return new SNSClient({
    credentials,
    region: context.region,
    ...resolveClientRetryOptions(retryConfig),
  });
}
