import {
  evaluateSelectorGlobally,
  resolveFunctionCallParameters,
  withThrottleRecovery,
} from "@infrascan/core";
import {
  EventBridgeClient,
  EventBridgeServiceException,
  ListEventBusesCommand,
  ListEventBusesCommandInput,
  ListEventBusesCommandOutput,
  DescribeEventBusCommand,
  DescribeEventBusCommandInput,
  DescribeEventBusCommandOutput,
  ListRulesCommand,
  ListRulesCommandInput,
  ListRulesCommandOutput,
  ListApiDestinationsCommand,
  ListApiDestinationsCommandInput,
  ListApiDestinationsCommandOutput,
  ListConnectionsCommand,
  ListConnectionsCommandInput,
  ListConnectionsCommandOutput,
} from "@aws-sdk/client-eventbridge";
import type {
  Connector,
  GenericState,
  AwsContext,
  Logger,
  EntityRoleData,
} from "@infrascan/shared-types";
import debug from "debug";

export async function ListEventBuses(
  client: EventBridgeClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("eventbridge:ListEventBuses");
  const state: GenericState[] = [];
  const label = `eventbridge:ListEventBuses in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: ListEventBusesCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new ListEventBusesCommand(preparedParams);
      const result: ListEventBusesCommandOutput = await withThrottleRecovery(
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
      pagingToken = result["NextToken"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof EventBridgeServiceException) {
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
    "EventBridge",
    "ListEventBuses",
    state,
  );
}
export async function DescribeEventBus(
  client: EventBridgeClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("eventbridge:DescribeEventBus");
  const state: GenericState[] = [];
  const label = `eventbridge:DescribeEventBus in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "Name",
      Selector: "EventBridge|ListEventBuses|[]._result.EventBuses[].Name",
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeEventBusCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: DescribeEventBusCommandInput = parameters;
    try {
      const cmd = new DescribeEventBusCommand(preparedParams);
      const result: DescribeEventBusCommandOutput = await withThrottleRecovery(
        () => client.send(cmd),
        { label, logger },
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
    } catch (err: unknown) {
      if (err instanceof EventBridgeServiceException) {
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
    "EventBridge",
    "DescribeEventBus",
    state,
  );
}

export async function ListRules(
  client: EventBridgeClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("eventbridge:ListRules");
  const state: GenericState[] = [];
  const label = `eventbridge:ListRules in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "EventBusName",
      Selector: "EventBridge|ListEventBuses|[]._result.EventBuses[].Name",
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as ListRulesCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: ListRulesCommandInput = structuredClone(parameters);
      preparedParams["NextToken"] = pagingToken;
      try {
        const cmd = new ListRulesCommand(preparedParams);
        const result: ListRulesCommandOutput = await withThrottleRecovery(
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
        pagingToken = result["NextToken"];
        if (pagingToken != null) {
          getterDebug("Found pagination token in response");
        } else {
          getterDebug("No pagination token found in response");
        }
      } catch (err: unknown) {
        if (err instanceof EventBridgeServiceException) {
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
    "EventBridge",
    "ListRules",
    state,
  );
}

export async function ListApiDestinations(
  client: EventBridgeClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("eventbridge:ListApiDestinations");
  const state: GenericState[] = [];
  const label = `eventbridge:ListApiDestinations in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: ListApiDestinationsCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new ListApiDestinationsCommand(preparedParams);
      const result: ListApiDestinationsCommandOutput =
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
      pagingToken = result["NextToken"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof EventBridgeServiceException) {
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
    "EventBridge",
    "ListApiDestinations",
    state,
  );
}

export async function ListConnections(
  client: EventBridgeClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("eventbridge:ListConnections");
  const state: GenericState[] = [];
  const label = `eventbridge:ListConnections in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: ListConnectionsCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new ListConnectionsCommand(preparedParams);
      const result: ListConnectionsCommandOutput = await withThrottleRecovery(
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
      pagingToken = result["NextToken"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof EventBridgeServiceException) {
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
    "EventBridge",
    "ListConnections",
    state,
  );
}

export async function getIamRoles(
  stateConnector: Connector,
): Promise<EntityRoleData[]> {
  const iamDebug = debug("eventbridge:iam");
  iamDebug("Pulling IAM roles from state");
  const state: EntityRoleData[] = [];
  const ListRulesRoleState = (await evaluateSelectorGlobally(
    "EventBridge|ListRules|[]._result.Rules[?RoleArn] | [].{roleArn:RoleArn,executor:Arn}",
    stateConnector,
  )) as EntityRoleData[];
  state.push(...ListRulesRoleState);
  return state;
}
