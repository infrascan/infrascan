import { CloudFrontClient } from "@aws-sdk/client-cloudfront";
import type { AwsCredentialIdentityProvider } from "@aws-sdk/types";
import { resolveClientRetryOptions } from "@infrascan/core";
import type { AwsContext, ClientRetryConfig } from "@infrascan/shared-types";
import debug from "debug";

const clientDebug = debug("cloudfront:client");

export function getClient(
  credentials: AwsCredentialIdentityProvider,
  context: AwsContext,
  retryConfig?: ClientRetryConfig,
): CloudFrontClient {
  clientDebug("Creating instance with context", context);
  return new CloudFrontClient({
    credentials,
    region: context.region,
    ...resolveClientRetryOptions(retryConfig),
  });
}
