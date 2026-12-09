import {
  resolveFunctionCallParameters,
  withThrottleRecovery,
} from "@infrascan/core";
import {
  Route53Client,
  Route53ServiceException,
  ListHostedZonesByNameCommand,
  ListHostedZonesByNameCommandInput,
  ListHostedZonesByNameCommandOutput,
  GetHostedZoneCommand,
  GetHostedZoneCommandInput,
  GetHostedZoneCommandOutput,
  ListResourceRecordSetsCommand,
  ListResourceRecordSetsCommandInput,
  ListResourceRecordSetsCommandOutput,
} from "@aws-sdk/client-route-53";
import type {
  Connector,
  GenericState,
  AwsContext,
  Logger,
} from "@infrascan/shared-types";
import debug from "debug";

export async function ListHostedZonesByName(
  client: Route53Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("route-53:ListHostedZonesByName");
  const state: GenericState[] = [];
  const label = `route-53:ListHostedZonesByName in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let extraTokens: Record<string, unknown> = {};
  let pageCount = 0;
  do {
    const preparedParams: ListHostedZonesByNameCommandInput = {};
    preparedParams["DNSName"] = pagingToken;
    Object.assign(preparedParams, extraTokens);
    try {
      const cmd = new ListHostedZonesByNameCommand(preparedParams);
      const result: ListHostedZonesByNameCommandOutput =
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
      pagingToken = result["NextDNSName"];
      extraTokens = {
        HostedZoneId: result["NextHostedZoneId"],
      };
      if (pagingToken != null) {
        getterDebug("Found pagination token in response");
      } else {
        getterDebug("No pagination token found in response");
      }
    } catch (err: unknown) {
      if (err instanceof Route53ServiceException) {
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
    "Route53",
    "ListHostedZonesByName",
    state,
  );
}
export async function GetHostedZone(
  client: Route53Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("route-53:GetHostedZone");
  const state: GenericState[] = [];
  const label = `route-53:GetHostedZone in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "Id",
      Selector:
        "Route53|ListHostedZonesByName|[]._result.HostedZones[] | [?Config.PrivateZone].Id",
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as GetHostedZoneCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: GetHostedZoneCommandInput = parameters;
    try {
      const cmd = new GetHostedZoneCommand(preparedParams);
      const result: GetHostedZoneCommandOutput = await withThrottleRecovery(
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
      if (err instanceof Route53ServiceException) {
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
    "Route53",
    "GetHostedZone",
    state,
  );
}

export async function ListResourceRecordSets(
  client: Route53Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("route-53:ListResourceRecordSets");
  const state: GenericState[] = [];
  const label = `route-53:ListResourceRecordSets in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "HostedZoneId",
      Selector: "Route53|ListHostedZonesByName|[]._result.HostedZones[].Id",
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as ListResourceRecordSetsCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let extraTokens: Record<string, unknown> = {};
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: ListResourceRecordSetsCommandInput =
        structuredClone(parameters);
      preparedParams["StartRecordName"] = pagingToken;
      Object.assign(preparedParams, extraTokens);
      try {
        const cmd = new ListResourceRecordSetsCommand(preparedParams);
        const result: ListResourceRecordSetsCommandOutput =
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
        pagingToken = result["NextRecordName"];
        extraTokens = {
          StartRecordType: result["NextRecordType"],
          StartRecordIdentifier: result["NextRecordIdentifier"],
        };
        if (pagingToken != null) {
          getterDebug("Found pagination token in response");
        } else {
          getterDebug("No pagination token found in response");
        }
      } catch (err: unknown) {
        if (err instanceof Route53ServiceException) {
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
    "Route53",
    "ListResourceRecordSets",
    state,
  );
}
