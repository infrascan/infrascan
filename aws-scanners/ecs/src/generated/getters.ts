import {
  evaluateSelectorGlobally,
  resolveFunctionCallParameters,
  withThrottleRecovery,
} from "@infrascan/core";
import {
  ECSClient,
  ECSServiceException,
  ListClustersCommand,
  ListClustersCommandInput,
  ListClustersCommandOutput,
  DescribeClustersCommand,
  DescribeClustersCommandInput,
  DescribeClustersCommandOutput,
  ListServicesCommand,
  ListServicesCommandInput,
  ListServicesCommandOutput,
  DescribeServicesCommand,
  DescribeServicesCommandInput,
  DescribeServicesCommandOutput,
  ListTasksCommand,
  ListTasksCommandInput,
  ListTasksCommandOutput,
  DescribeTasksCommand,
  DescribeTasksCommandInput,
  DescribeTasksCommandOutput,
  DescribeTaskDefinitionCommand,
  DescribeTaskDefinitionCommandInput,
  DescribeTaskDefinitionCommandOutput,
} from "@aws-sdk/client-ecs";
import type {
  Connector,
  GenericState,
  AwsContext,
  Logger,
  EntityRoleData,
} from "@infrascan/shared-types";
import debug from "debug";

export async function ListClusters(
  client: ECSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ecs:ListClusters");
  const state: GenericState[] = [];
  const label = `ecs:ListClusters in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [{ Key: "maxResults", Value: 100 }];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as ListClustersCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: ListClustersCommandInput =
        structuredClone(parameters);
      preparedParams["nextToken"] = pagingToken;
      try {
        const cmd = new ListClustersCommand(preparedParams);
        const result: ListClustersCommandOutput = await withThrottleRecovery(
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
        if (err instanceof ECSServiceException) {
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
    "ECS",
    "ListClusters",
    state,
  );
}
export async function DescribeClusters(
  client: ECSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ecs:DescribeClusters");
  const state: GenericState[] = [];
  const label = `ecs:DescribeClusters in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "clusters",
      Selector: "ECS|ListClusters|[]._result.clusterArns | [?length(@)>`0`]",
    },
    {
      Key: "include",
      Value: [
        "ATTACHMENTS",
        "SETTINGS",
        "CONFIGURATIONS",
        "STATISTICS",
        "TAGS",
      ],
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeClustersCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: DescribeClustersCommandInput = parameters;
    try {
      const cmd = new DescribeClustersCommand(preparedParams);
      const result: DescribeClustersCommandOutput = await withThrottleRecovery(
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
      if (err instanceof ECSServiceException) {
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
    "ECS",
    "DescribeClusters",
    state,
  );
}

export async function ListServices(
  client: ECSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ecs:ListServices");
  const state: GenericState[] = [];
  const label = `ecs:ListServices in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    { Key: "cluster", Selector: "ECS|ListClusters|[]._result.clusterArns[]" },
    { Key: "maxResults", Value: 10 },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as ListServicesCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: ListServicesCommandInput =
        structuredClone(parameters);
      preparedParams["nextToken"] = pagingToken;
      try {
        const cmd = new ListServicesCommand(preparedParams);
        const result: ListServicesCommandOutput = await withThrottleRecovery(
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
        if (err instanceof ECSServiceException) {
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
    "ECS",
    "ListServices",
    state,
  );
}
export async function DescribeServices(
  client: ECSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ecs:DescribeServices");
  const state: GenericState[] = [];
  const label = `ecs:DescribeServices in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "cluster",
      Selector: "ECS|ListServices|[?_result.serviceArns]._parameters.cluster",
    },
    {
      Key: "services",
      Selector: "ECS|ListServices|[?_result.serviceArns]._result.serviceArns",
    },
    { Key: "include", Value: ["TAGS"] },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeServicesCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: DescribeServicesCommandInput = parameters;
    try {
      const cmd = new DescribeServicesCommand(preparedParams);
      const result: DescribeServicesCommandOutput = await withThrottleRecovery(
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
      if (err instanceof ECSServiceException) {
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
    "ECS",
    "DescribeServices",
    state,
  );
}

export async function ListTasks(
  client: ECSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ecs:ListTasks");
  const state: GenericState[] = [];
  const label = `ecs:ListTasks in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    { Key: "cluster", Selector: "ECS|ListClusters|[]._result.clusterArns[]" },
    { Key: "maxResults", Value: 100 },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as ListTasksCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: ListTasksCommandInput = structuredClone(parameters);
      preparedParams["nextToken"] = pagingToken;
      try {
        const cmd = new ListTasksCommand(preparedParams);
        const result: ListTasksCommandOutput = await withThrottleRecovery(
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
        if (err instanceof ECSServiceException) {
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
    "ECS",
    "ListTasks",
    state,
  );
}
export async function DescribeTasks(
  client: ECSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ecs:DescribeTasks");
  const state: GenericState[] = [];
  const label = `ecs:DescribeTasks in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "cluster",
      Selector: "ECS|ListTasks|[?_result.taskArns]._parameters.cluster",
    },
    {
      Key: "tasks",
      Selector: "ECS|ListTasks|[?_result.taskArns]._result.taskArns",
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeTasksCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: DescribeTasksCommandInput = parameters;
    try {
      const cmd = new DescribeTasksCommand(preparedParams);
      const result: DescribeTasksCommandOutput = await withThrottleRecovery(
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
      if (err instanceof ECSServiceException) {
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
    "ECS",
    "DescribeTasks",
    state,
  );
}
export async function DescribeTaskDefinition(
  client: ECSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ecs:DescribeTaskDefinition");
  const state: GenericState[] = [];
  const label = `ecs:DescribeTaskDefinition in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "taskDefinition",
      Selector: "ECS|DescribeTasks|[]._result.tasks[].taskDefinitionArn",
    },
    { Key: "include", Value: ["TAGS"] },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeTaskDefinitionCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: DescribeTaskDefinitionCommandInput = parameters;
    try {
      const cmd = new DescribeTaskDefinitionCommand(preparedParams);
      const result: DescribeTaskDefinitionCommandOutput =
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
      if (err instanceof ECSServiceException) {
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
    "ECS",
    "DescribeTaskDefinition",
    state,
  );
}

export async function getIamRoles(
  stateConnector: Connector,
): Promise<EntityRoleData[]> {
  const iamDebug = debug("ecs:iam");
  iamDebug("Pulling IAM roles from state");
  const state: EntityRoleData[] = [];
  const DescribeTaskDefinitionRoleState = (await evaluateSelectorGlobally(
    "ECS|DescribeTaskDefinition|[]._result.taskDefinition | [].{roleArn:taskRoleArn,executor:taskDefinitionArn}",
    stateConnector,
  )) as EntityRoleData[];
  state.push(...DescribeTaskDefinitionRoleState);
  const DescribeTaskDefinitionRoleState1 = (await evaluateSelectorGlobally(
    "ECS|DescribeTaskDefinition|[]._result.taskDefinition | [].{roleArn:executionRoleArn,executor:taskDefinitionArn}",
    stateConnector,
  )) as EntityRoleData[];
  state.push(...DescribeTaskDefinitionRoleState1);
  return state;
}
