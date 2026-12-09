import {
  resolveFunctionCallParameters,
  withThrottleRecovery,
} from "@infrascan/core";
import {
  ApiGatewayV2Client,
  ApiGatewayV2ServiceException,
  GetApisCommand,
  GetApisCommandInput,
  GetApisCommandOutput,
  GetDomainNamesCommand,
  GetDomainNamesCommandInput,
  GetDomainNamesCommandOutput,
  GetRoutesCommand,
  GetRoutesCommandInput,
  GetRoutesCommandOutput,
  GetIntegrationsCommand,
  GetIntegrationsCommandInput,
  GetIntegrationsCommandOutput,
  GetAuthorizersCommand,
  GetAuthorizersCommandInput,
  GetAuthorizersCommandOutput,
} from "@aws-sdk/client-apigatewayv2";
import type {
  Connector,
  GenericState,
  AwsContext,
  Logger,
} from "@infrascan/shared-types";
import debug from "debug";

export async function GetApis(
  client: ApiGatewayV2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("apigatewayv2:GetApis");
  const state: GenericState[] = [];
  const label = `apigatewayv2:GetApis in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: GetApisCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new GetApisCommand(preparedParams);
      const result: GetApisCommandOutput = await withThrottleRecovery(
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
      if (err instanceof ApiGatewayV2ServiceException) {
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
    "ApiGatewayV2",
    "GetApis",
    state,
  );
}

export async function GetDomainNames(
  client: ApiGatewayV2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("apigatewayv2:GetDomainNames");
  const state: GenericState[] = [];
  const label = `apigatewayv2:GetDomainNames in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: GetDomainNamesCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new GetDomainNamesCommand(preparedParams);
      const result: GetDomainNamesCommandOutput = await withThrottleRecovery(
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
      if (err instanceof ApiGatewayV2ServiceException) {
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
    "ApiGatewayV2",
    "GetDomainNames",
    state,
  );
}

export async function GetRoutes(
  client: ApiGatewayV2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("apigatewayv2:GetRoutes");
  const state: GenericState[] = [];
  const label = `apigatewayv2:GetRoutes in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    { Key: "ApiId", Selector: "ApiGatewayV2|GetApis|[]._result.Items[].ApiId" },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as GetRoutesCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: GetRoutesCommandInput = structuredClone(parameters);
      preparedParams["NextToken"] = pagingToken;
      try {
        const cmd = new GetRoutesCommand(preparedParams);
        const result: GetRoutesCommandOutput = await withThrottleRecovery(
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
        if (err instanceof ApiGatewayV2ServiceException) {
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
    "ApiGatewayV2",
    "GetRoutes",
    state,
  );
}

export async function GetIntegrations(
  client: ApiGatewayV2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("apigatewayv2:GetIntegrations");
  const state: GenericState[] = [];
  const label = `apigatewayv2:GetIntegrations in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    { Key: "ApiId", Selector: "ApiGatewayV2|GetApis|[]._result.Items[].ApiId" },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as GetIntegrationsCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: GetIntegrationsCommandInput =
        structuredClone(parameters);
      preparedParams["NextToken"] = pagingToken;
      try {
        const cmd = new GetIntegrationsCommand(preparedParams);
        const result: GetIntegrationsCommandOutput = await withThrottleRecovery(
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
        if (err instanceof ApiGatewayV2ServiceException) {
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
    "ApiGatewayV2",
    "GetIntegrations",
    state,
  );
}

export async function GetAuthorizers(
  client: ApiGatewayV2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("apigatewayv2:GetAuthorizers");
  const state: GenericState[] = [];
  const label = `apigatewayv2:GetAuthorizers in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    { Key: "ApiId", Selector: "ApiGatewayV2|GetApis|[]._result.Items[].ApiId" },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as GetAuthorizersCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: GetAuthorizersCommandInput =
        structuredClone(parameters);
      preparedParams["NextToken"] = pagingToken;
      try {
        const cmd = new GetAuthorizersCommand(preparedParams);
        const result: GetAuthorizersCommandOutput = await withThrottleRecovery(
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
        if (err instanceof ApiGatewayV2ServiceException) {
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
    "ApiGatewayV2",
    "GetAuthorizers",
    state,
  );
}
