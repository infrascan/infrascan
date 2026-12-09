import {
  evaluateSelectorGlobally,
  resolveFunctionCallParameters,
  withThrottleRecovery,
} from "@infrascan/core";
import {
  SFNClient,
  SFNServiceException,
  ListStateMachinesCommand,
  ListStateMachinesCommandInput,
  ListStateMachinesCommandOutput,
  DescribeStateMachineCommand,
  DescribeStateMachineCommandInput,
  DescribeStateMachineCommandOutput,
} from "@aws-sdk/client-sfn";
import type {
  Connector,
  GenericState,
  AwsContext,
  Logger,
  EntityRoleData,
} from "@infrascan/shared-types";
import debug from "debug";

export async function ListStateMachines(
  client: SFNClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("sfn:ListStateMachines");
  const state: GenericState[] = [];
  const label = `sfn:ListStateMachines in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [{ Key: "maxResults", Value: 1000 }];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as ListStateMachinesCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: ListStateMachinesCommandInput =
        structuredClone(parameters);
      preparedParams["nextToken"] = pagingToken;
      try {
        const cmd = new ListStateMachinesCommand(preparedParams);
        const result: ListStateMachinesCommandOutput =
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
        if (err instanceof SFNServiceException) {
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
    "SFN",
    "ListStateMachines",
    state,
  );
}
export async function DescribeStateMachine(
  client: SFNClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("sfn:DescribeStateMachine");
  const state: GenericState[] = [];
  const label = `sfn:DescribeStateMachine in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "stateMachineArn",
      Selector:
        "SFN|ListStateMachines|[]._result.stateMachines | [].stateMachineArn",
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeStateMachineCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: DescribeStateMachineCommandInput = parameters;
    try {
      const cmd = new DescribeStateMachineCommand(preparedParams);
      const result: DescribeStateMachineCommandOutput =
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
      if (err instanceof SFNServiceException) {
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
    "SFN",
    "DescribeStateMachine",
    state,
  );
}

export async function getIamRoles(
  stateConnector: Connector,
): Promise<EntityRoleData[]> {
  const iamDebug = debug("sfn:iam");
  iamDebug("Pulling IAM roles from state");
  const state: EntityRoleData[] = [];
  const DescribeStateMachineRoleState = (await evaluateSelectorGlobally(
    "SFN|DescribeStateMachine|[]._result.{roleArn:roleArn,executor:stateMachineArn}",
    stateConnector,
  )) as EntityRoleData[];
  state.push(...DescribeStateMachineRoleState);
  return state;
}
