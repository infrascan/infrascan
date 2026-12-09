import {
  resolveFunctionCallParameters,
  withThrottleRecovery,
} from "@infrascan/core";
import {
  CloudWatchLogsClient,
  CloudWatchLogsServiceException,
  DescribeLogGroupsCommand,
  DescribeLogGroupsCommandInput,
  DescribeLogGroupsCommandOutput,
  DescribeSubscriptionFiltersCommand,
  DescribeSubscriptionFiltersCommandInput,
  DescribeSubscriptionFiltersCommandOutput,
} from "@aws-sdk/client-cloudwatch-logs";
import type {
  Connector,
  GenericState,
  AwsContext,
  Logger,
} from "@infrascan/shared-types";
import debug from "debug";

export async function DescribeLogGroups(
  client: CloudWatchLogsClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("cloudwatch-logs:DescribeLogGroups");
  const state: GenericState[] = [];
  const label = `cloudwatch-logs:DescribeLogGroups in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeLogGroupsCommandInput = {};
    preparedParams["nextToken"] = pagingToken;
    try {
      const cmd = new DescribeLogGroupsCommand(preparedParams);
      const result: DescribeLogGroupsCommandOutput = await withThrottleRecovery(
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
      pagingToken = result["nextToken"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof CloudWatchLogsServiceException) {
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
    "CloudWatchLogs",
    "DescribeLogGroups",
    state,
  );
}

export async function DescribeSubscriptionFilters(
  client: CloudWatchLogsClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("cloudwatch-logs:DescribeSubscriptionFilters");
  const state: GenericState[] = [];
  const label = `cloudwatch-logs:DescribeSubscriptionFilters in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "logGroupName",
      Selector:
        "CloudWatchLogs|DescribeLogGroups|[]._result.logGroups[].logGroupName",
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeSubscriptionFiltersCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: DescribeSubscriptionFiltersCommandInput =
        structuredClone(parameters);
      preparedParams["nextToken"] = pagingToken;
      try {
        const cmd = new DescribeSubscriptionFiltersCommand(preparedParams);
        const result: DescribeSubscriptionFiltersCommandOutput =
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
        pagingToken = result["nextToken"];
        if (pagingToken != null) {
          getterDebug("Found pagination token in response");
        } else {
          getterDebug("No pagination token found in response");
        }
      } catch (err: unknown) {
        if (err instanceof CloudWatchLogsServiceException) {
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
            `Stopped paging ${label} for ${JSON.stringify(
              parameters,
            )} after ${pageCount} page(s), so its results are incomplete.`,
          );
        }
        pagingToken = undefined;
      }
    } while (pagingToken != null);
  }
  getterDebug("Recording state");
  await stateConnector.onServiceScanCompleteCallback(
    context.account,
    context.region,
    "CloudWatchLogs",
    "DescribeSubscriptionFilters",
    state,
  );
}
