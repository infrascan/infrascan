import {
  resolveFunctionCallParameters,
  withThrottleRecovery,
} from "@infrascan/core";
import {
  S3Client,
  S3ServiceException,
  ListBucketsCommand,
  ListBucketsCommandInput,
  ListBucketsCommandOutput,
  GetBucketTaggingCommand,
  GetBucketTaggingCommandInput,
  GetBucketTaggingCommandOutput,
  GetBucketNotificationConfigurationCommand,
  GetBucketNotificationConfigurationCommandInput,
  GetBucketNotificationConfigurationCommandOutput,
  GetBucketWebsiteCommand,
  GetBucketWebsiteCommandInput,
  GetBucketWebsiteCommandOutput,
  GetBucketAclCommand,
  GetBucketAclCommandInput,
  GetBucketAclCommandOutput,
  GetBucketPolicyCommand,
  GetBucketPolicyCommandInput,
  GetBucketPolicyCommandOutput,
} from "@aws-sdk/client-s3";
import type {
  Connector,
  GenericState,
  AwsContext,
  Logger,
} from "@infrascan/shared-types";
import debug from "debug";

export async function ListBuckets(
  client: S3Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("s3:ListBuckets");
  const state: GenericState[] = [];
  const label = `s3:ListBuckets in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [{ Key: "MaxBuckets", Value: 10000 }];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as ListBucketsCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: ListBucketsCommandInput =
        structuredClone(parameters);
      preparedParams["ContinuationToken"] = pagingToken;
      try {
        const cmd = new ListBucketsCommand(preparedParams);
        const result: ListBucketsCommandOutput = await withThrottleRecovery(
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
        pagingToken = result["ContinuationToken"];
        if (pagingToken != null) {
          getterDebug("Found pagination token in response");
        } else {
          getterDebug("No pagination token found in response");
        }
      } catch (err: unknown) {
        if (err instanceof S3ServiceException) {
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
    "S3",
    "ListBuckets",
    state,
  );
}
export async function GetBucketTagging(
  client: S3Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("s3:GetBucketTagging");
  const state: GenericState[] = [];
  const label = `s3:GetBucketTagging in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    { Key: "Bucket", Selector: "S3|ListBuckets|[]._result.Buckets[].Name" },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as GetBucketTaggingCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: GetBucketTaggingCommandInput = parameters;
    try {
      const cmd = new GetBucketTaggingCommand(preparedParams);
      const result: GetBucketTaggingCommandOutput = await withThrottleRecovery(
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
      if (err instanceof S3ServiceException) {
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
    "S3",
    "GetBucketTagging",
    state,
  );
}
export async function GetBucketNotificationConfiguration(
  client: S3Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("s3:GetBucketNotificationConfiguration");
  const state: GenericState[] = [];
  const label = `s3:GetBucketNotificationConfiguration in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    { Key: "Bucket", Selector: "S3|ListBuckets|[]._result.Buckets[].Name" },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as GetBucketNotificationConfigurationCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: GetBucketNotificationConfigurationCommandInput =
      parameters;
    try {
      const cmd = new GetBucketNotificationConfigurationCommand(preparedParams);
      const result: GetBucketNotificationConfigurationCommandOutput =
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
      if (err instanceof S3ServiceException) {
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
    "S3",
    "GetBucketNotificationConfiguration",
    state,
  );
}
export async function GetBucketWebsite(
  client: S3Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("s3:GetBucketWebsite");
  const state: GenericState[] = [];
  const label = `s3:GetBucketWebsite in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    { Key: "Bucket", Selector: "S3|ListBuckets|[]._result.Buckets[].Name" },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as GetBucketWebsiteCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: GetBucketWebsiteCommandInput = parameters;
    try {
      const cmd = new GetBucketWebsiteCommand(preparedParams);
      const result: GetBucketWebsiteCommandOutput = await withThrottleRecovery(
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
      if (err instanceof S3ServiceException) {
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
    "S3",
    "GetBucketWebsite",
    state,
  );
}
export async function GetBucketAcl(
  client: S3Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("s3:GetBucketAcl");
  const state: GenericState[] = [];
  const label = `s3:GetBucketAcl in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    { Key: "Bucket", Selector: "S3|ListBuckets|[]._result.Buckets[].Name" },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as GetBucketAclCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: GetBucketAclCommandInput = parameters;
    try {
      const cmd = new GetBucketAclCommand(preparedParams);
      const result: GetBucketAclCommandOutput = await withThrottleRecovery(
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
      if (err instanceof S3ServiceException) {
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
    "S3",
    "GetBucketAcl",
    state,
  );
}
export async function GetBucketPolicy(
  client: S3Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("s3:GetBucketPolicy");
  const state: GenericState[] = [];
  const label = `s3:GetBucketPolicy in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    { Key: "Bucket", Selector: "S3|ListBuckets|[]._result.Buckets[].Name" },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as GetBucketPolicyCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: GetBucketPolicyCommandInput = parameters;
    try {
      const cmd = new GetBucketPolicyCommand(preparedParams);
      const result: GetBucketPolicyCommandOutput = await withThrottleRecovery(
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
      if (err instanceof S3ServiceException) {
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
    "S3",
    "GetBucketPolicy",
    state,
  );
}
