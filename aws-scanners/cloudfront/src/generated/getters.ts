import {
  resolveFunctionCallParameters,
  withThrottleRecovery,
} from "@infrascan/core";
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
  const label = `cloudfront:ListDistributions in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: ListDistributionsCommandInput = {};
    preparedParams["Marker"] = pagingToken;
    try {
      const cmd = new ListDistributionsCommand(preparedParams);
      const result: ListDistributionsCommandOutput = await withThrottleRecovery(
        () => client.send(cmd),
        { label, logger },
      );
      pageCount += 1;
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
          logger.warn(`${label} failed even after retrying`, err);
        } else {
          logger.warn("Encountered unretryable error", err);
        }
      } else {
        logger.error("Encountered unexpected error", err);
      }
      if (pageCount > 0) {
        logger.warn(
          `Stopped paging ${label} after ${pageCount} page(s), so its results are incomplete.`,
        );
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
  const label = `cloudfront:GetDistributionConfig in ${context.region}`;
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
      const result: GetDistributionConfigCommandOutput =
        await withThrottleRecovery(() => client.send(cmd), { label, logger });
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
          logger.warn(`${label} failed even after retrying`, err);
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
  const label = `cloudfront:ListTagsForResource in ${context.region}`;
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
      const result: ListTagsForResourceCommandOutput =
        await withThrottleRecovery(() => client.send(cmd), { label, logger });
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
          logger.warn(`${label} failed even after retrying`, err);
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
  const label = `cloudfront:ListOriginAccessControls in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: ListOriginAccessControlsCommandInput = {};
    preparedParams["Marker"] = pagingToken;
    try {
      const cmd = new ListOriginAccessControlsCommand(preparedParams);
      const result: ListOriginAccessControlsCommandOutput =
        await withThrottleRecovery(() => client.send(cmd), { label, logger });
      pageCount += 1;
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
          logger.warn(`${label} failed even after retrying`, err);
        } else {
          logger.warn("Encountered unretryable error", err);
        }
      } else {
        logger.error("Encountered unexpected error", err);
      }
      if (pageCount > 0) {
        logger.warn(
          `Stopped paging ${label} after ${pageCount} page(s), so its results are incomplete.`,
        );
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
