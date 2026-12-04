import type {
  DescribeServerlessCachesCommandInput,
  DescribeServerlessCachesCommandOutput,
  ServerlessCache,
} from "@aws-sdk/client-elasticache";
import { evaluateSelector, tryNormalizeDateEpoch } from "@infrascan/core";
import type {
  BaseState,
  State,
  TranslatedEntity,
  WithCallContext,
} from "@infrascan/shared-types";
import { type CacheEndpoint, type EngineDetails, toEndpoint } from "./shared";

export interface ServerlessCacheLimits {
  dataStorage?: {
    minimum?: number;
    maximum?: number;
    unit?: string;
  };
  ecpuPerSecond?: {
    minimum?: number;
    maximum?: number;
  };
}

export interface ServerlessCacheDetails {
  name?: string;
  status?: string;
  engine: EngineDetails & { majorVersion?: string };
  endpoint?: CacheEndpoint;
  readerEndpoint?: CacheEndpoint;
  usageLimits?: ServerlessCacheLimits;
  userGroupId?: string;
  snapshotRetentionLimit?: number;
  dailySnapshotTime?: string;
  networkType?: string;
}

export type ServerlessCacheState =
  BaseState<DescribeServerlessCachesCommandInput> & {
    elasticache: { serverlessCache: ServerlessCacheDetails };
  };

export const ElastiCacheServerlessCacheEntity: TranslatedEntity<
  ServerlessCacheState,
  State<
    DescribeServerlessCachesCommandOutput,
    DescribeServerlessCachesCommandInput
  >,
  WithCallContext<ServerlessCache, DescribeServerlessCachesCommandInput>
> = {
  version: "0.1.0",
  debugLabel: "elasticache-serverless-cache",
  provider: "aws",
  command: "DescribeServerlessCaches",
  category: "elasticache",
  subcategory: "serverless-cache",
  nodeType: "elasticache-serverless-cache",
  selector: "ElastiCache|DescribeServerlessCaches|[]",

  getState(state, context) {
    return evaluateSelector(
      context.account,
      context.region,
      ElastiCacheServerlessCacheEntity.selector,
      state,
    );
  },

  translate(val) {
    return (val._result.ServerlessCaches ?? [])
      .filter((cache) => cache.ARN != null && cache.ServerlessCacheName != null)
      .map((cache) => ({
        ...cache,
        $metadata: val._metadata,
        $parameters: val._parameters,
      }));
  },

  components: {
    $metadata(val) {
      return {
        version: ElastiCacheServerlessCacheEntity.version,
        timestamp: val.$metadata.timestamp,
      };
    },

    $graph(val) {
      return {
        id: val.ARN!,
        label: val.ServerlessCacheName!,
        nodeClass: "visual",
        nodeType: ElastiCacheServerlessCacheEntity.nodeType,
        parent: `${val.$metadata.account}-${val.$metadata.region}`,
      };
    },

    $source(val) {
      return {
        command: ElastiCacheServerlessCacheEntity.command,
        parameters: val.$parameters,
      };
    },

    tenant(val) {
      return {
        tenantId: val.$metadata.account,
        provider: ElastiCacheServerlessCacheEntity.provider,
        partition: val.$metadata.partition,
      };
    },

    location(val) {
      return {
        code: val.$metadata.region,
      };
    },

    resource(val) {
      return {
        id: val.ARN!,
        name: val.ServerlessCacheName!,
        category: ElastiCacheServerlessCacheEntity.category,
        subcategory: ElastiCacheServerlessCacheEntity.subcategory,
        description: val.Description || undefined,
      };
    },

    audit(val) {
      return {
        createdAt: tryNormalizeDateEpoch(val.CreateTime),
      };
    },

    encryption(val) {
      return {
        keyId: val.KmsKeyId,
      };
    },

    network(val) {
      return {
        securityGroups: val.SecurityGroupIds ?? [],
        targetSubnets: val.SubnetIds ?? [],
      };
    },

    dns(val) {
      const domains = [val.Endpoint?.Address, val.ReaderEndpoint?.Address];
      return {
        domains: domains.filter((domain): domain is string => domain != null),
      };
    },

    elasticache(val) {
      const limits = val.CacheUsageLimits;
      return {
        serverlessCache: {
          name: val.ServerlessCacheName,
          status: val.Status,
          engine: {
            type: val.Engine,
            version: val.FullEngineVersion,
            majorVersion: val.MajorEngineVersion,
          },
          endpoint: toEndpoint(val.Endpoint),
          readerEndpoint: toEndpoint(val.ReaderEndpoint),
          usageLimits:
            limits != null
              ? {
                  dataStorage:
                    limits.DataStorage != null
                      ? {
                          minimum: limits.DataStorage.Minimum,
                          maximum: limits.DataStorage.Maximum,
                          unit: limits.DataStorage.Unit,
                        }
                      : undefined,
                  ecpuPerSecond:
                    limits.ECPUPerSecond != null
                      ? {
                          minimum: limits.ECPUPerSecond.Minimum,
                          maximum: limits.ECPUPerSecond.Maximum,
                        }
                      : undefined,
                }
              : undefined,
          userGroupId: val.UserGroupId,
          snapshotRetentionLimit: val.SnapshotRetentionLimit,
          dailySnapshotTime: val.DailySnapshotTime,
          networkType: val.NetworkType,
        },
      };
    },
  },
};
