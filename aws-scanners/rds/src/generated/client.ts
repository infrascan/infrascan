import { RDSClient } from "@aws-sdk/client-rds";
import type { AwsCredentialIdentityProvider } from "@aws-sdk/types";
import { resolveClientRetryOptions } from "@infrascan/core";
import type { AwsContext, ClientRetryConfig } from "@infrascan/shared-types";
import debug from "debug";

const clientDebug = debug("rds:client");

export function getClient(
  credentials: AwsCredentialIdentityProvider,
  context: AwsContext,
  retryConfig?: ClientRetryConfig,
): RDSClient {
  clientDebug("Creating instance with context", context);
  return new RDSClient({
    credentials,
    region: context.region,
    ...resolveClientRetryOptions(retryConfig),
  });
}
