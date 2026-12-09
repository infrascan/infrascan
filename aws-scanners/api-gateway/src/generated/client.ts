import { ApiGatewayV2Client } from "@aws-sdk/client-apigatewayv2";
import type { AwsCredentialIdentityProvider } from "@aws-sdk/types";
import { resolveClientRetryOptions } from "@infrascan/core";
import type { AwsContext, ClientRetryConfig } from "@infrascan/shared-types";
import debug from "debug";

const clientDebug = debug("apigatewayv2:client");

export function getClient(
  credentials: AwsCredentialIdentityProvider,
  context: AwsContext,
  retryConfig?: ClientRetryConfig,
): ApiGatewayV2Client {
  clientDebug("Creating instance with context", context);
  return new ApiGatewayV2Client({
    credentials,
    region: context.region,
    ...resolveClientRetryOptions(retryConfig),
  });
}
