import { KMSClient } from "@aws-sdk/client-kms";
import type { AwsCredentialIdentityProvider } from "@aws-sdk/types";
import { resolveClientRetryOptions } from "@infrascan/core";
import type { AwsContext, ClientRetryConfig } from "@infrascan/shared-types";
import debug from "debug";

const clientDebug = debug("kms:client");

export function getClient(
  credentials: AwsCredentialIdentityProvider,
  context: AwsContext,
  retryConfig?: ClientRetryConfig,
): KMSClient {
  clientDebug("Creating instance with context", context);
  return new KMSClient({
    credentials,
    region: context.region,
    ...resolveClientRetryOptions(retryConfig),
  });
}
