import type {
  CacheSubnetGroup,
  DescribeCacheSubnetGroupsCommandInput,
  DescribeCacheSubnetGroupsCommandOutput,
  Endpoint,
  LogDeliveryConfiguration,
} from "@aws-sdk/client-elasticache";
import { evaluateSelector } from "@infrascan/core";
import type {
  CommandCallMetadata,
  Connector,
  Serialized,
  State,
} from "@infrascan/shared-types";

const DEFAULT_PARTITION = "aws";

export interface EngineDetails {
  /**
   * e.g. redis, valkey, memcached
   */
  type?: string;
  version?: string;
}

export interface CacheEndpoint {
  address?: string;
  port?: number;
}

export interface LogDelivery {
  /**
   * slow-log or engine-log
   */
  logType?: string;
  /**
   * cloudwatch-logs or kinesis-firehose
   */
  destinationType?: string;
  /**
   * The log group name or Firehose delivery stream name
   */
  destination?: string;
  format?: string;
  status?: string;
}

export interface EncryptionDetails {
  atRest?: boolean;
  inTransit?: boolean;
  /**
   * preferred or required, when in-transit encryption is enabled
   */
  inTransitMode?: string;
  authTokenEnabled?: boolean;
}

/**
 * Key used to scope resource identifiers (which are only unique per account and region).
 */
export function scopedKey(
  metadata: Pick<CommandCallMetadata, "account" | "region">,
  identifier: string,
): string {
  return `${metadata.account}|${metadata.region}|${identifier}`;
}

export function toEndpoint(
  endpoint: Serialized<Endpoint> | undefined,
): CacheEndpoint | undefined {
  if (endpoint == null) {
    return undefined;
  }
  return { address: endpoint.Address, port: endpoint.Port };
}

export function toLogDelivery(
  configs: Serialized<LogDeliveryConfiguration>[] | undefined,
): LogDelivery[] {
  return (configs ?? []).map((config) => ({
    logType: config.LogType,
    destinationType: config.DestinationType,
    destination:
      config.DestinationDetails?.CloudWatchLogsDetails?.LogGroup ??
      config.DestinationDetails?.KinesisFirehoseDetails?.DeliveryStream,
    format: config.LogFormat,
    status: config.Status,
  }));
}

/**
 * ElastiCache ARNs take the form `arn:<partition>:elasticache:<region>:<account>:<resource-type>:<identifier>`.
 */
export function buildElastiCacheArn(
  resourceType: "cluster" | "replicationgroup" | "serverlesscache",
  identifier: string,
  metadata: Pick<CommandCallMetadata, "account" | "region" | "partition">,
): string {
  return `arn:${metadata.partition ?? DEFAULT_PARTITION}:elasticache:${
    metadata.region
  }:${metadata.account}:${resourceType}:${identifier}`;
}

/**
 * The ID of a CloudWatch log group node is its ARN without the trailing `:*`.
 */
export function buildLogGroupArn(
  logGroupName: string,
  metadata: Pick<CommandCallMetadata, "account" | "region" | "partition">,
): string {
  return `arn:${metadata.partition ?? DEFAULT_PARTITION}:logs:${
    metadata.region
  }:${metadata.account}:log-group:${logGroupName}`;
}

type SubnetGroupPage = Serialized<
  State<
    DescribeCacheSubnetGroupsCommandOutput,
    DescribeCacheSubnetGroupsCommandInput
  >
>;

/**
 * Cache clusters only record their subnet group's name, so the VPC and subnets are resolved from
 * DescribeCacheSubnetGroups. Keyed with `scopedKey`.
 */
export async function getSubnetGroups(
  account: string,
  region: string,
  state: Connector,
): Promise<Record<string, Serialized<CacheSubnetGroup>>> {
  const subnetGroupPages = await evaluateSelector<SubnetGroupPage>(
    account,
    region,
    "ElastiCache|DescribeCacheSubnetGroups|[]",
    state,
  );
  const subnetGroups: Record<string, Serialized<CacheSubnetGroup>> = {};
  for (const page of subnetGroupPages) {
    for (const subnetGroup of page._result.CacheSubnetGroups ?? []) {
      if (subnetGroup.CacheSubnetGroupName != null) {
        subnetGroups[
          scopedKey(page._metadata, subnetGroup.CacheSubnetGroupName)
        ] = subnetGroup;
      }
    }
  }
  return subnetGroups;
}

export function getSubnetIds(
  subnetGroup: Serialized<CacheSubnetGroup> | undefined,
): string[] {
  return (subnetGroup?.Subnets ?? [])
    .map((subnet) => subnet.SubnetIdentifier)
    .filter((subnetId): subnetId is string => subnetId != null);
}
