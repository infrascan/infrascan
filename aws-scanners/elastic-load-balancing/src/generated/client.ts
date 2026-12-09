import { ElasticLoadBalancingV2Client } from "@aws-sdk/client-elastic-load-balancing-v2";
import type { AwsCredentialIdentityProvider } from "@aws-sdk/types";
import { resolveClientRetryOptions } from "@infrascan/core";
import type { AwsContext, ClientRetryConfig } from "@infrascan/shared-types";
import debug from "debug";

const clientDebug = debug("elastic-load-balancing-v2:client");

export function getClient(
  credentials: AwsCredentialIdentityProvider,
  context: AwsContext,
  retryConfig?: ClientRetryConfig,
): ElasticLoadBalancingV2Client {
  clientDebug("Creating instance with context", context);
  return new ElasticLoadBalancingV2Client({
    credentials,
    region: context.region,
    ...resolveClientRetryOptions(retryConfig),
  });
}
