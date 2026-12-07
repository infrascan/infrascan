import { resolveFunctionCallParameters } from "@infrascan/core";
import {
  CloudFrontClient,
  CloudFrontServiceException,
  ListDistributionsCommand,
  ListDistributionsCommandInput,
  ListDistributionsCommandOutput,
  GetDistributionConfigCommand,
  GetDistributionConfigCommandInput,
  GetDistributionConfigCommandOutput,
  ListTagsForResourceCommand,
  ListTagsForResourceCommandInput,
  ListTagsForResourceCommandOutput,
  ListOriginAccessControlsCommand,
  ListOriginAccessControlsCommandInput,
  ListOriginAccessControlsCommandOutput,
} from "@aws-sdk/client-cloudfront";
import type {
  Connector,
  GenericState,
  AwsContext,
  Logger,
} from "@infrascan/shared-types";
import debug from "debug";

export async function ListDistributions(
  client: CloudFrontClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("cloudfront:ListDistributions");
  const state: GenericState[] = [];
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  do {
    const preparedParams: ListDistributionsCommandInput = {};
    preparedParams["Marker"] = pagingToken;
    try {
      const cmd = new ListDistributionsCommand(preparedParams);
      const result: ListDistributionsCommandOutput = await client.send(cmd);
      state.push({
        _metadata: {
          account: context.account,
          region: context.region,
          timestamp: Date.now(),
        },
        _parameters: preparedParams,
        _result: result,
      });
      pagingToken = result["DistributionList"]?.["NextMarker"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof CloudFrontServiceException) {
        if (err?.$retryable) {
          logger.warn("Encountered retryable error", err);
        } else {
          logger.warn("Encountered unretryable error", err);
        }
      } else {
        logger.error("Encountered unexpected error", err);
      }
      pagingToken = undefined;
    }
  } while (pagingToken != null);
  getterDebug("Recording state");
  await stateConnector.onServiceScanCompleteCallback(
    context.account,
    context.region,
    "CloudFront",
    "ListDistributions",
    state,
  );
}
export async function GetDistributionConfig(
  client: CloudFrontClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("cloudfront:GetDistributionConfig");
  const state: GenericState[] = [];
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "Id",
      Selector:
        "CloudFront|ListDistributions|[]._result.DistributionList.Items[].Id",
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as GetDistributionConfigCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: GetDistributionConfigCommandInput = parameters;
    try {
      const cmd = new GetDistributionConfigCommand(preparedParams);
      const result: GetDistributionConfigCommandOutput = await client.send(cmd);
      state.push({
        _metadata: {
          account: context.account,
          region: context.region,
          timestamp: Date.now(),
        },
        _parameters: preparedParams,
        _result: result,
      });
    } catch (err: unknown) {
      if (err instanceof CloudFrontServiceException) {
        if (err?.$retryable) {
          logger.warn("Encountered retryable error", err);
        } else {
          logger.warn("Encountered unretryable error", err);
        }
      } else {
        logger.error("Encountered unexpected error", err);
      }
    }
  }
  getterDebug("Recording state");
  await stateConnector.onServiceScanCompleteCallback(
    context.account,
    context.region,
    "CloudFront",
    "GetDistributionConfig",
    state,
  );
}
export async function ListTagsForResource(
  client: CloudFrontClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("cloudfront:ListTagsForResource");
  const state: GenericState[] = [];
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "Resource",
      Selector:
        "CloudFront|ListDistributions|[]._result.DistributionList.Items[].ARN",
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as ListTagsForResourceCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: ListTagsForResourceCommandInput = parameters;
    try {
      const cmd = new ListTagsForResourceCommand(preparedParams);
      const result: ListTagsForResourceCommandOutput = await client.send(cmd);
      state.push({
        _metadata: {
          account: context.account,
          region: context.region,
          timestamp: Date.now(),
        },
        _parameters: preparedParams,
        _result: result,
      });
    } catch (err: unknown) {
      if (err instanceof CloudFrontServiceException) {
        if (err?.$retryable) {
          logger.warn("Encountered retryable error", err);
        } else {
          logger.warn("Encountered unretryable error", err);
        }
      } else {
        logger.error("Encountered unexpected error", err);
      }
    }
  }
  getterDebug("Recording state");
  await stateConnector.onServiceScanCompleteCallback(
    context.account,
    context.region,
    "CloudFront",
    "ListTagsForResource",
    state,
  );
}

export async function ListOriginAccessControls(
  client: CloudFrontClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("cloudfront:ListOriginAccessControls");
  const state: GenericState[] = [];
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  do {
    const preparedParams: ListOriginAccessControlsCommandInput = {};
    preparedParams["Marker"] = pagingToken;
    try {
      const cmd = new ListOriginAccessControlsCommand(preparedParams);
      const result: ListOriginAccessControlsCommandOutput = await client.send(
        cmd,
      );
      state.push({
        _metadata: {
          account: context.account,
          region: context.region,
          timestamp: Date.now(),
        },
        _parameters: preparedParams,
        _result: result,
      });
      pagingToken = result["OriginAccessControlList"]?.["NextMarker"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof CloudFrontServiceException) {
        if (err?.$retryable) {
          logger.warn("Encountered retryable error", err);
        } else {
          logger.warn("Encountered unretryable error", err);
        }
      } else {
        logger.error("Encountered unexpected error", err);
      }
      pagingToken = undefined;
    }
  } while (pagingToken != null);
  getterDebug("Recording state");
  await stateConnector.onServiceScanCompleteCallback(
    context.account,
    context.region,
    "CloudFront",
    "ListOriginAccessControls",
    state,
  );
}
