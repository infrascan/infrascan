import {
  resolveFunctionCallParameters,
  withThrottleRecovery,
} from "@infrascan/core";
import {
  RDSClient,
  RDSServiceException,
  DescribeDBInstancesCommand,
  DescribeDBInstancesCommandInput,
  DescribeDBInstancesCommandOutput,
  DescribeDBClustersCommand,
  DescribeDBClustersCommandInput,
  DescribeDBClustersCommandOutput,
  DescribeDBSubnetGroupsCommand,
  DescribeDBSubnetGroupsCommandInput,
  DescribeDBSubnetGroupsCommandOutput,
  DescribeDBProxiesCommand,
  DescribeDBProxiesCommandInput,
  DescribeDBProxiesCommandOutput,
  DescribeDBProxyTargetsCommand,
  DescribeDBProxyTargetsCommandInput,
  DescribeDBProxyTargetsCommandOutput,
  DescribeGlobalClustersCommand,
  DescribeGlobalClustersCommandInput,
  DescribeGlobalClustersCommandOutput,
} from "@aws-sdk/client-rds";
import type {
  Connector,
  GenericState,
  AwsContext,
  Logger,
} from "@infrascan/shared-types";
import debug from "debug";

export async function DescribeDBInstances(
  client: RDSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("rds:DescribeDBInstances");
  const state: GenericState[] = [];
  const label = `rds:DescribeDBInstances in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeDBInstancesCommandInput = {};
    preparedParams["Marker"] = pagingToken;
    try {
      const cmd = new DescribeDBInstancesCommand(preparedParams);
      const result: DescribeDBInstancesCommandOutput =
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
      pagingToken = result["Marker"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof RDSServiceException) {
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
    "RDS",
    "DescribeDBInstances",
    state,
  );
}

export async function DescribeDBClusters(
  client: RDSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("rds:DescribeDBClusters");
  const state: GenericState[] = [];
  const label = `rds:DescribeDBClusters in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeDBClustersCommandInput = {};
    preparedParams["Marker"] = pagingToken;
    try {
      const cmd = new DescribeDBClustersCommand(preparedParams);
      const result: DescribeDBClustersCommandOutput =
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
      pagingToken = result["Marker"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof RDSServiceException) {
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
    "RDS",
    "DescribeDBClusters",
    state,
  );
}

export async function DescribeDBSubnetGroups(
  client: RDSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("rds:DescribeDBSubnetGroups");
  const state: GenericState[] = [];
  const label = `rds:DescribeDBSubnetGroups in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeDBSubnetGroupsCommandInput = {};
    preparedParams["Marker"] = pagingToken;
    try {
      const cmd = new DescribeDBSubnetGroupsCommand(preparedParams);
      const result: DescribeDBSubnetGroupsCommandOutput =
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
      pagingToken = result["Marker"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof RDSServiceException) {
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
    "RDS",
    "DescribeDBSubnetGroups",
    state,
  );
}

export async function DescribeDBProxies(
  client: RDSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("rds:DescribeDBProxies");
  const state: GenericState[] = [];
  const label = `rds:DescribeDBProxies in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeDBProxiesCommandInput = {};
    preparedParams["Marker"] = pagingToken;
    try {
      const cmd = new DescribeDBProxiesCommand(preparedParams);
      const result: DescribeDBProxiesCommandOutput = await withThrottleRecovery(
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
      pagingToken = result["Marker"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof RDSServiceException) {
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
    "RDS",
    "DescribeDBProxies",
    state,
  );
}

export async function DescribeDBProxyTargets(
  client: RDSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("rds:DescribeDBProxyTargets");
  const state: GenericState[] = [];
  const label = `rds:DescribeDBProxyTargets in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "DBProxyName",
      Selector: "RDS|DescribeDBProxies|[]._result.DBProxies[].DBProxyName",
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeDBProxyTargetsCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: DescribeDBProxyTargetsCommandInput =
        structuredClone(parameters);
      preparedParams["Marker"] = pagingToken;
      try {
        const cmd = new DescribeDBProxyTargetsCommand(preparedParams);
        const result: DescribeDBProxyTargetsCommandOutput =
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
        pagingToken = result["Marker"];
        if (pagingToken != null) {
          getterDebug("Found pagination token in response");
        } else {
          getterDebug("No pagination token found in response");
        }
      } catch (err: unknown) {
        if (err instanceof RDSServiceException) {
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
    "RDS",
    "DescribeDBProxyTargets",
    state,
  );
}

export async function DescribeGlobalClusters(
  client: RDSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("rds:DescribeGlobalClusters");
  const state: GenericState[] = [];
  const label = `rds:DescribeGlobalClusters in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeGlobalClustersCommandInput = {};
    preparedParams["Marker"] = pagingToken;
    try {
      const cmd = new DescribeGlobalClustersCommand(preparedParams);
      const result: DescribeGlobalClustersCommandOutput =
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
      pagingToken = result["Marker"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof RDSServiceException) {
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
    "RDS",
    "DescribeGlobalClusters",
    state,
  );
}
