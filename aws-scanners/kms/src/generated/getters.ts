import {
  resolveFunctionCallParameters,
  withThrottleRecovery,
} from "@infrascan/core";
import {
  KMSClient,
  KMSServiceException,
  ListKeysCommand,
  ListKeysCommandInput,
  ListKeysCommandOutput,
  DescribeKeyCommand,
  DescribeKeyCommandInput,
  DescribeKeyCommandOutput,
  ListAliasesCommand,
  ListAliasesCommandInput,
  ListAliasesCommandOutput,
} from "@aws-sdk/client-kms";
import type {
  Connector,
  GenericState,
  AwsContext,
  Logger,
} from "@infrascan/shared-types";
import debug from "debug";

export async function ListKeys(
  client: KMSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("kms:ListKeys");
  const state: GenericState[] = [];
  const label = `kms:ListKeys in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: ListKeysCommandInput = {};
    preparedParams["Marker"] = pagingToken;
    try {
      const cmd = new ListKeysCommand(preparedParams);
      const result: ListKeysCommandOutput = await withThrottleRecovery(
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
      pagingToken = result["NextMarker"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof KMSServiceException) {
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
    "KMS",
    "ListKeys",
    state,
  );
}
export async function DescribeKey(
  client: KMSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("kms:DescribeKey");
  const state: GenericState[] = [];
  const label = `kms:DescribeKey in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    { Key: "KeyId", Selector: "KMS|ListKeys|[]._result.Keys[].KeyId" },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeKeyCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: DescribeKeyCommandInput = parameters;
    try {
      const cmd = new DescribeKeyCommand(preparedParams);
      const result: DescribeKeyCommandOutput = await withThrottleRecovery(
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
      if (err instanceof KMSServiceException) {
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
    "KMS",
    "DescribeKey",
    state,
  );
}

export async function ListAliases(
  client: KMSClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("kms:ListAliases");
  const state: GenericState[] = [];
  const label = `kms:ListAliases in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: ListAliasesCommandInput = {};
    preparedParams["Marker"] = pagingToken;
    try {
      const cmd = new ListAliasesCommand(preparedParams);
      const result: ListAliasesCommandOutput = await withThrottleRecovery(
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
      pagingToken = result["NextMarker"];
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof KMSServiceException) {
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
    "KMS",
    "ListAliases",
    state,
  );
}
