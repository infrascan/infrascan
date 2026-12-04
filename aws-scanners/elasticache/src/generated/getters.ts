import { resolveFunctionCallParameters } from "@infrascan/core";
import {
  ElastiCacheClient,
  ElastiCacheServiceException,
  DescribeCacheClustersCommand,
  DescribeCacheClustersCommandInput,
  DescribeCacheClustersCommandOutput,
  DescribeReplicationGroupsCommand,
  DescribeReplicationGroupsCommandInput,
  DescribeReplicationGroupsCommandOutput,
  DescribeServerlessCachesCommand,
  DescribeServerlessCachesCommandInput,
  DescribeServerlessCachesCommandOutput,
  DescribeCacheSubnetGroupsCommand,
  DescribeCacheSubnetGroupsCommandInput,
  DescribeCacheSubnetGroupsCommandOutput,
} from "@aws-sdk/client-elasticache";
import type {
  Connector,
  GenericState,
  AwsContext,
  Logger,
} from "@infrascan/shared-types";
import debug from "debug";

export async function DescribeCacheClusters(
  client: ElastiCacheClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("elasticache:DescribeCacheClusters");
  const state: GenericState[] = [];
  getterDebug("Fetching state");
  const resolvers = [{ Key: "ShowCacheNodeInfo", Value: true }];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeCacheClustersCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: DescribeCacheClustersCommandInput =
        structuredClone(parameters);
      preparedParams["Marker"] = pagingToken;
      try {
        const cmd = new DescribeCacheClustersCommand(preparedParams);
        const result: DescribeCacheClustersCommandOutput = await client.send(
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
        pagingToken = result["Marker"];
        if (pagingToken != null) {
          getterDebug("Found pagination token in response");
        } else {
          getterDebug("No pagination token found in response");
        }
      } catch (err: unknown) {
        if (err instanceof ElastiCacheServiceException) {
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
  }
  getterDebug("Recording state");
  await stateConnector.onServiceScanCompleteCallback(
    context.account,
    context.region,
    "ElastiCache",
    "DescribeCacheClusters",
    state,
  );
}

export async function DescribeReplicationGroups(
  client: ElastiCacheClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("elasticache:DescribeReplicationGroups");
  const state: GenericState[] = [];
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  do {
    const preparedParams: DescribeReplicationGroupsCommandInput = {};
    preparedParams["Marker"] = pagingToken;
    try {
      const cmd = new DescribeReplicationGroupsCommand(preparedParams);
      const result: DescribeReplicationGroupsCommandOutput = await client.send(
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
      pagingToken = result["Marker"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof ElastiCacheServiceException) {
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
    "ElastiCache",
    "DescribeReplicationGroups",
    state,
  );
}

export async function DescribeServerlessCaches(
  client: ElastiCacheClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("elasticache:DescribeServerlessCaches");
  const state: GenericState[] = [];
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  do {
    const preparedParams: DescribeServerlessCachesCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new DescribeServerlessCachesCommand(preparedParams);
      const result: DescribeServerlessCachesCommandOutput = await client.send(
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
      pagingToken = result["NextToken"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof ElastiCacheServiceException) {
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
    "ElastiCache",
    "DescribeServerlessCaches",
    state,
  );
}

export async function DescribeCacheSubnetGroups(
  client: ElastiCacheClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("elasticache:DescribeCacheSubnetGroups");
  const state: GenericState[] = [];
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  do {
    const preparedParams: DescribeCacheSubnetGroupsCommandInput = {};
    preparedParams["Marker"] = pagingToken;
    try {
      const cmd = new DescribeCacheSubnetGroupsCommand(preparedParams);
      const result: DescribeCacheSubnetGroupsCommandOutput = await client.send(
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
      pagingToken = result["Marker"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof ElastiCacheServiceException) {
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
    "ElastiCache",
    "DescribeCacheSubnetGroups",
    state,
  );
}
