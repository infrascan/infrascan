import {
  resolveFunctionCallParameters,
  withThrottleRecovery,
} from "@infrascan/core";
import {
  DynamoDBClient,
  DynamoDBServiceException,
  ListTablesCommand,
  ListTablesCommandInput,
  ListTablesCommandOutput,
  DescribeTableCommand,
  DescribeTableCommandInput,
  DescribeTableCommandOutput,
} from "@aws-sdk/client-dynamodb";
import type {
  Connector,
  GenericState,
  AwsContext,
  Logger,
} from "@infrascan/shared-types";
import debug from "debug";

export async function ListTables(
  client: DynamoDBClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("dynamodb:ListTables");
  const state: GenericState[] = [];
  const label = `dynamodb:ListTables in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: ListTablesCommandInput = {};
    preparedParams["ExclusiveStartTableName"] = pagingToken;
    try {
      const cmd = new ListTablesCommand(preparedParams);
      const result: ListTablesCommandOutput = await withThrottleRecovery(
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
      pagingToken = result["LastEvaluatedTableName"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof DynamoDBServiceException) {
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
    "DynamoDB",
    "ListTables",
    state,
  );
}
export async function DescribeTable(
  client: DynamoDBClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("dynamodb:DescribeTable");
  const state: GenericState[] = [];
  const label = `dynamodb:DescribeTable in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "TableName",
      Selector: "DynamoDB|ListTables|[]._result.TableNames[]",
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeTableCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: DescribeTableCommandInput = parameters;
    try {
      const cmd = new DescribeTableCommand(preparedParams);
      const result: DescribeTableCommandOutput = await withThrottleRecovery(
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
      if (err instanceof DynamoDBServiceException) {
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
    "DynamoDB",
    "DescribeTable",
    state,
  );
}
