import {
  resolveFunctionCallParameters,
  withThrottleRecovery,
} from "@infrascan/core";
import {
  EC2Client,
  EC2ServiceException,
  DescribeVpcsCommand,
  DescribeVpcsCommandInput,
  DescribeVpcsCommandOutput,
  DescribeSubnetsCommand,
  DescribeSubnetsCommandInput,
  DescribeSubnetsCommandOutput,
  DescribeSecurityGroupsCommand,
  DescribeSecurityGroupsCommandInput,
  DescribeSecurityGroupsCommandOutput,
  DescribeLaunchTemplatesCommand,
  DescribeLaunchTemplatesCommandInput,
  DescribeLaunchTemplatesCommandOutput,
  DescribeLaunchTemplateVersionsCommand,
  DescribeLaunchTemplateVersionsCommandInput,
  DescribeLaunchTemplateVersionsCommandOutput,
  DescribeNetworkInterfacesCommand,
  DescribeNetworkInterfacesCommandInput,
  DescribeNetworkInterfacesCommandOutput,
  DescribeNatGatewaysCommand,
  DescribeNatGatewaysCommandInput,
  DescribeNatGatewaysCommandOutput,
  DescribeVpcAttributeCommand,
  DescribeVpcAttributeCommandInput,
  DescribeVpcAttributeCommandOutput,
  DescribeRouteTablesCommand,
  DescribeRouteTablesCommandInput,
  DescribeRouteTablesCommandOutput,
  DescribeInternetGatewaysCommand,
  DescribeInternetGatewaysCommandInput,
  DescribeInternetGatewaysCommandOutput,
  DescribeEgressOnlyInternetGatewaysCommand,
  DescribeEgressOnlyInternetGatewaysCommandInput,
  DescribeEgressOnlyInternetGatewaysCommandOutput,
  DescribeVpcEndpointsCommand,
  DescribeVpcEndpointsCommandInput,
  DescribeVpcEndpointsCommandOutput,
  DescribeNetworkAclsCommand,
  DescribeNetworkAclsCommandInput,
  DescribeNetworkAclsCommandOutput,
  DescribeVpcPeeringConnectionsCommand,
  DescribeVpcPeeringConnectionsCommandInput,
  DescribeVpcPeeringConnectionsCommandOutput,
  DescribeTransitGatewaysCommand,
  DescribeTransitGatewaysCommandInput,
  DescribeTransitGatewaysCommandOutput,
  DescribeTransitGatewayAttachmentsCommand,
  DescribeTransitGatewayAttachmentsCommandInput,
  DescribeTransitGatewayAttachmentsCommandOutput,
  DescribeVpnGatewaysCommand,
  DescribeVpnGatewaysCommandInput,
  DescribeVpnGatewaysCommandOutput,
  DescribeManagedPrefixListsCommand,
  DescribeManagedPrefixListsCommandInput,
  DescribeManagedPrefixListsCommandOutput,
  DescribeDhcpOptionsCommand,
  DescribeDhcpOptionsCommandInput,
  DescribeDhcpOptionsCommandOutput,
  DescribeFlowLogsCommand,
  DescribeFlowLogsCommandInput,
  DescribeFlowLogsCommandOutput,
  DescribeAddressesCommand,
  DescribeAddressesCommandInput,
  DescribeAddressesCommandOutput,
} from "@aws-sdk/client-ec2";
import type {
  Connector,
  GenericState,
  AwsContext,
  Logger,
} from "@infrascan/shared-types";
import debug from "debug";

export async function DescribeVpcs(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeVpcs");
  const state: GenericState[] = [];
  const label = `ec2:DescribeVpcs in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeVpcsCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new DescribeVpcsCommand(preparedParams);
      const result: DescribeVpcsCommandOutput = await withThrottleRecovery(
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
      if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeVpcs",
    state,
  );
}

export async function DescribeSubnets(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeSubnets");
  const state: GenericState[] = [];
  const label = `ec2:DescribeSubnets in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "Filters",
      Selector:
        "EC2|DescribeVpcs|[]._result.Vpcs[].[{Name: 'vpc-id', Values: [VpcId]}]",
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeSubnetsCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: DescribeSubnetsCommandInput =
        structuredClone(parameters);
      preparedParams["NextToken"] = pagingToken;
      try {
        const cmd = new DescribeSubnetsCommand(preparedParams);
        const result: DescribeSubnetsCommandOutput = await withThrottleRecovery(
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
        if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeSubnets",
    state,
  );
}

export async function DescribeSecurityGroups(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeSecurityGroups");
  const state: GenericState[] = [];
  const label = `ec2:DescribeSecurityGroups in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeSecurityGroupsCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new DescribeSecurityGroupsCommand(preparedParams);
      const result: DescribeSecurityGroupsCommandOutput =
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
      if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeSecurityGroups",
    state,
  );
}

export async function DescribeLaunchTemplates(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeLaunchTemplates");
  const state: GenericState[] = [];
  const label = `ec2:DescribeLaunchTemplates in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeLaunchTemplatesCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new DescribeLaunchTemplatesCommand(preparedParams);
      const result: DescribeLaunchTemplatesCommandOutput =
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
      if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeLaunchTemplates",
    state,
  );
}

export async function DescribeLaunchTemplateVersions(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeLaunchTemplateVersions");
  const state: GenericState[] = [];
  const label = `ec2:DescribeLaunchTemplateVersions in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "LaunchTemplateId",
      Selector:
        "EC2|DescribeLaunchTemplates|[]._result.LaunchTemplates[].LaunchTemplateId",
    },
    { Key: "Versions", Value: ["$Latest", "$Default"] },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeLaunchTemplateVersionsCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: DescribeLaunchTemplateVersionsCommandInput =
        structuredClone(parameters);
      preparedParams["NextToken"] = pagingToken;
      try {
        const cmd = new DescribeLaunchTemplateVersionsCommand(preparedParams);
        const result: DescribeLaunchTemplateVersionsCommandOutput =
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
        if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeLaunchTemplateVersions",
    state,
  );
}

export async function DescribeNetworkInterfaces(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeNetworkInterfaces");
  const state: GenericState[] = [];
  const label = `ec2:DescribeNetworkInterfaces in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [{ Key: "MaxResults", Value: 1000 }];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeNetworkInterfacesCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: DescribeNetworkInterfacesCommandInput =
        structuredClone(parameters);
      preparedParams["NextToken"] = pagingToken;
      try {
        const cmd = new DescribeNetworkInterfacesCommand(preparedParams);
        const result: DescribeNetworkInterfacesCommandOutput =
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
        if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeNetworkInterfaces",
    state,
  );
}

export async function DescribeNatGateways(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeNatGateways");
  const state: GenericState[] = [];
  const label = `ec2:DescribeNatGateways in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [{ Key: "MaxResults", Value: 1000 }];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeNatGatewaysCommandInput[];
  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      // Clone the resolved parameters for each page, so the state recorded for earlier pages keeps the token it was requested with
      const preparedParams: DescribeNatGatewaysCommandInput =
        structuredClone(parameters);
      preparedParams["NextToken"] = pagingToken;
      try {
        const cmd = new DescribeNatGatewaysCommand(preparedParams);
        const result: DescribeNatGatewaysCommandOutput =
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
        if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeNatGateways",
    state,
  );
}
export async function DescribeVpcAttribute(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeVpcAttribute");
  const state: GenericState[] = [];
  const label = `ec2:DescribeVpcAttribute in ${context.region}`;
  getterDebug("Fetching state");
  const resolvers = [
    {
      Key: "VpcId",
      Selector: "EC2|DescribeVpcs|[]._result.Vpcs[].[VpcId, VpcId][]",
    },
    {
      Key: "Attribute",
      Selector:
        "EC2|DescribeVpcs|[]._result.Vpcs[].['enableDnsSupport', 'enableDnsHostnames'][]",
    },
  ];
  const parameterQueue = (await resolveFunctionCallParameters(
    context.account,
    context.region,
    resolvers,
    stateConnector,
  )) as DescribeVpcAttributeCommandInput[];
  for (const parameters of parameterQueue) {
    const preparedParams: DescribeVpcAttributeCommandInput = parameters;
    try {
      const cmd = new DescribeVpcAttributeCommand(preparedParams);
      const result: DescribeVpcAttributeCommandOutput =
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
      if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeVpcAttribute",
    state,
  );
}

export async function DescribeRouteTables(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeRouteTables");
  const state: GenericState[] = [];
  const label = `ec2:DescribeRouteTables in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeRouteTablesCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new DescribeRouteTablesCommand(preparedParams);
      const result: DescribeRouteTablesCommandOutput =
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
      if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeRouteTables",
    state,
  );
}

export async function DescribeInternetGateways(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeInternetGateways");
  const state: GenericState[] = [];
  const label = `ec2:DescribeInternetGateways in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeInternetGatewaysCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new DescribeInternetGatewaysCommand(preparedParams);
      const result: DescribeInternetGatewaysCommandOutput =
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
      if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeInternetGateways",
    state,
  );
}

export async function DescribeEgressOnlyInternetGateways(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeEgressOnlyInternetGateways");
  const state: GenericState[] = [];
  const label = `ec2:DescribeEgressOnlyInternetGateways in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeEgressOnlyInternetGatewaysCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new DescribeEgressOnlyInternetGatewaysCommand(preparedParams);
      const result: DescribeEgressOnlyInternetGatewaysCommandOutput =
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
      if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeEgressOnlyInternetGateways",
    state,
  );
}

export async function DescribeVpcEndpoints(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeVpcEndpoints");
  const state: GenericState[] = [];
  const label = `ec2:DescribeVpcEndpoints in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeVpcEndpointsCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new DescribeVpcEndpointsCommand(preparedParams);
      const result: DescribeVpcEndpointsCommandOutput =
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
      if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeVpcEndpoints",
    state,
  );
}

export async function DescribeNetworkAcls(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeNetworkAcls");
  const state: GenericState[] = [];
  const label = `ec2:DescribeNetworkAcls in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeNetworkAclsCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new DescribeNetworkAclsCommand(preparedParams);
      const result: DescribeNetworkAclsCommandOutput =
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
      if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeNetworkAcls",
    state,
  );
}

export async function DescribeVpcPeeringConnections(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeVpcPeeringConnections");
  const state: GenericState[] = [];
  const label = `ec2:DescribeVpcPeeringConnections in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeVpcPeeringConnectionsCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new DescribeVpcPeeringConnectionsCommand(preparedParams);
      const result: DescribeVpcPeeringConnectionsCommandOutput =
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
      if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeVpcPeeringConnections",
    state,
  );
}

export async function DescribeTransitGateways(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeTransitGateways");
  const state: GenericState[] = [];
  const label = `ec2:DescribeTransitGateways in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeTransitGatewaysCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new DescribeTransitGatewaysCommand(preparedParams);
      const result: DescribeTransitGatewaysCommandOutput =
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
      if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeTransitGateways",
    state,
  );
}

export async function DescribeTransitGatewayAttachments(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeTransitGatewayAttachments");
  const state: GenericState[] = [];
  const label = `ec2:DescribeTransitGatewayAttachments in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeTransitGatewayAttachmentsCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new DescribeTransitGatewayAttachmentsCommand(preparedParams);
      const result: DescribeTransitGatewayAttachmentsCommandOutput =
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
      if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeTransitGatewayAttachments",
    state,
  );
}
export async function DescribeVpnGateways(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeVpnGateways");
  const state: GenericState[] = [];
  const label = `ec2:DescribeVpnGateways in ${context.region}`;
  getterDebug("DescribeVpnGateways");
  const preparedParams: DescribeVpnGatewaysCommandInput = {};
  try {
    const cmd = new DescribeVpnGatewaysCommand(preparedParams);
    const result: DescribeVpnGatewaysCommandOutput = await withThrottleRecovery(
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
    if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeVpnGateways",
    state,
  );
}

export async function DescribeManagedPrefixLists(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeManagedPrefixLists");
  const state: GenericState[] = [];
  const label = `ec2:DescribeManagedPrefixLists in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeManagedPrefixListsCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new DescribeManagedPrefixListsCommand(preparedParams);
      const result: DescribeManagedPrefixListsCommandOutput =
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
      if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeManagedPrefixLists",
    state,
  );
}

export async function DescribeDhcpOptions(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeDhcpOptions");
  const state: GenericState[] = [];
  const label = `ec2:DescribeDhcpOptions in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeDhcpOptionsCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new DescribeDhcpOptionsCommand(preparedParams);
      const result: DescribeDhcpOptionsCommandOutput =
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
      if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeDhcpOptions",
    state,
  );
}

export async function DescribeFlowLogs(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeFlowLogs");
  const state: GenericState[] = [];
  const label = `ec2:DescribeFlowLogs in ${context.region}`;
  getterDebug("Fetching state");
  let pagingToken: string | undefined;
  let pageCount = 0;
  do {
    const preparedParams: DescribeFlowLogsCommandInput = {};
    preparedParams["NextToken"] = pagingToken;
    try {
      const cmd = new DescribeFlowLogsCommand(preparedParams);
      const result: DescribeFlowLogsCommandOutput = await withThrottleRecovery(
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
      if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeFlowLogs",
    state,
  );
}
export async function DescribeAddresses(
  client: EC2Client,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("ec2:DescribeAddresses");
  const state: GenericState[] = [];
  const label = `ec2:DescribeAddresses in ${context.region}`;
  getterDebug("DescribeAddresses");
  const preparedParams: DescribeAddressesCommandInput = {};
  try {
    const cmd = new DescribeAddressesCommand(preparedParams);
    const result: DescribeAddressesCommandOutput = await withThrottleRecovery(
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
    if (err instanceof EC2ServiceException) {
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
    "EC2",
    "DescribeAddresses",
    state,
  );
}
