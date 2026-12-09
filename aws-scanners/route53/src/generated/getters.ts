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
  getterDebug("ListHostedZonesByName");
  const preparedParams: ListHostedZonesByNameCommandInput = {};
  try {
    const cmd = new ListHostedZonesByNameCommand(preparedParams);
    const result: ListHostedZonesByNameCommandOutput =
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
    const preparedParams: ListResourceRecordSetsCommandInput = parameters;
    try {
      const cmd = new ListResourceRecordSetsCommand(preparedParams);
      const result: ListResourceRecordSetsCommandOutput =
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
    "ListResourceRecordSets",
    state,
  );
}
