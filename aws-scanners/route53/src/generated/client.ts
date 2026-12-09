import { Route53Client } from "@aws-sdk/client-route-53";
import type { AwsCredentialIdentityProvider } from "@aws-sdk/types";
import { resolveClientRetryOptions } from "@infrascan/core";
import type { AwsContext, ClientRetryConfig } from "@infrascan/shared-types";
import debug from "debug";

const clientDebug = debug("route-53:client");

export function getClient(
  credentials: AwsCredentialIdentityProvider,
  context: AwsContext,
  retryConfig?: ClientRetryConfig,
): Route53Client {
  clientDebug("Creating instance with context", context);
  return new Route53Client({
    credentials,
    region: context.region,
    ...resolveClientRetryOptions(retryConfig),
  });
}
