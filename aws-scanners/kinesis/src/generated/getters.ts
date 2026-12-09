import {
  resolveFunctionCallParameters,
  withThrottleRecovery,
} from "@infrascan/core";
import {
  KinesisClient,
  KinesisServiceException,
  ListStreamsCommand,
  ListStreamsCommandInput,
  ListStreamsCommandOutput,
  DescribeStreamSummaryCommand,
  DescribeStreamSummaryCommandInput,
  DescribeStreamSummaryCommandOutput,
  ListStreamConsumersCommand,
  ListStreamConsumersCommandInput,
  ListStreamConsumersCommandOutput,
} from "@aws-sdk/client-kinesis";
import type {
  Connector,
  GenericState,
  AwsContext,
  Logger,
} from "@infrascan/shared-types";
import debug from "debug";

export async function ListStreams(
  client: KinesisClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("kinesis:ListStreams");
  const state: GenericState[] = [];
  const label = `kinesis:ListStreams in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: ListStreamsCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new ListStreamsCommand(preparedParams);
      const result: ListStreamsCommandOutput = await withThrottleRecovery(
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
      if (err instanceof KinesisServiceException) {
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
    "Kinesis",
    "ListStreams",
    state,
  );
}
export async function DescribeStreamSummary(
  client: KinesisClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("kinesis:DescribeStreamSummary");
  const state: GenericState[] = [];
  const label = `kinesis:DescribeStreamSummary in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "StreamARN",
      Selector: "Kinesis|ListStreams|[]._result.StreamSummaries[].StreamARN",
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeStreamSummaryCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: DescribeStreamSummaryCommandInput = parameters;
    try {
      const cmd = new DescribeStreamSummaryCommand(preparedParams);
      const result: DescribeStreamSummaryCommandOutput =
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
      if (err instanceof KinesisServiceException) {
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
    "Kinesis",
    "DescribeStreamSummary",
    state,
  );
}

export async function ListStreamConsumers(
  client: KinesisClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("kinesis:ListStreamConsumers");
  const state: GenericState[] = [];
  const label = `kinesis:ListStreamConsumers in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "StreamARN",
      Selector: "Kinesis|ListStreams|[]._result.StreamSummaries[].StreamARN",
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as ListStreamConsumersCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: ListStreamConsumersCommandInput =
        structuredClone(parameters);
      preparedParams["NextToken"] = pagingToken;
      try {
        const cmd = new ListStreamConsumersCommand(preparedParams);
        const result: ListStreamConsumersCommandOutput =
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
        if (err instanceof KinesisServiceException) {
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
    "Kinesis",
    "ListStreamConsumers",
    state,
  );
}
