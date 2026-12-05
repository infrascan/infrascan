import type {
  CacheCluster,
  CacheSubnetGroup,
  DescribeCacheClustersCommandInput,
  DescribeCacheClustersCommandOutput,
  DescribeReplicationGroupsCommandInput,
  DescribeReplicationGroupsCommandOutput,
} from "@aws-sdk/client-elasticache";
import { evaluateSelector, tryNormalizeDateEpoch } from "@infrascan/core";
import type {
  BaseState,
  Serialized,
  State,
  TranslatedEntity,
  WithCallContext,
} from "@infrascan/shared-types";
import {
  type CacheEndpoint,
  type EncryptionDetails,
  type EngineDetails,
  type LogDelivery,
  buildElastiCacheArn,
  getSubnetGroups,
  getSubnetIds,
  scopedKey,
  toEndpoint,
  toLogDelivery,
} from "./shared";

export interface CacheNodeDetails {
  cacheNodeId?: string;
  status?: string;
  endpoint?: CacheEndpoint;
  availabilityZone?: string;
}

export interface CacheClusterDetails {
  cacheClusterId?: string;
  status?: string;
  engine: EngineDetails;
  nodeType?: string;
  numCacheNodes?: number;
  /**
   * Set for Valkey and Redis OSS clusters which are a node of a replication group
   */
  replicationGroupId?: string;
  /**
   * The cluster's own endpoint, reported for Memcached clusters
   */
  configurationEndpoint?: CacheEndpoint;
  cacheNodes: CacheNodeDetails[];
  subnetGroupName?: string;
  encryption: EncryptionDetails;
  snapshotRetentionLimit?: number;
  notificationTopicArn?: string;
  logDelivery: LogDelivery[];
  networkType?: string;
}

export type CacheClusterState = BaseState<DescribeCacheClustersCommandInput> & {
  elasticache: { cacheCluster: CacheClusterDetails };
};

type CacheClusterPage = Serialized<
  State<DescribeCacheClustersCommandOutput, DescribeCacheClustersCommandInput>
>;
type ReplicationGroupPage = Serialized<
  State<
    DescribeReplicationGroupsCommandOutput,
    DescribeReplicationGroupsCommandInput
  >
>;

type CacheClusterPageWithContext = State<
  DescribeCacheClustersCommandOutput,
  DescribeCacheClustersCommandInput
> & {
  _subnetGroups: Record<string, CacheSubnetGroup>;
  _replicationGroupArns: Record<string, string>;
};

type CacheClusterWithContext = WithCallContext<
  CacheCluster,
  DescribeCacheClustersCommandInput
> & {
  ResolvedSubnetGroup?: CacheSubnetGroup;
  ReplicationGroupArn?: string;
};

export const ElastiCacheClusterEntity: TranslatedEntity<
  CacheClusterState,
  CacheClusterPageWithContext,
  CacheClusterWithContext
> = {
  version: "0.1.0",
  debugLabel: "elasticache-cluster",
  provider: "aws",
  command: "DescribeCacheClusters",
  category: "elasticache",
  subcategory: "cluster",
  nodeType: "elasticache-cluster",
  selector: "ElastiCache|DescribeCacheClusters|[]",

  async getState(state, context) {
    const clusterPages = await evaluateSelector<CacheClusterPage>(
      context.account,
      context.region,
      ElastiCacheClusterEntity.selector,
      state,
    );
    const replicationGroupPages = await evaluateSelector<ReplicationGroupPage>(
      context.account,
      context.region,
      "ElastiCache|DescribeReplicationGroups|[]",
      state,
    );
    const subnetGroups = await getSubnetGroups(
      context.account,
      context.region,
      state,
    );
    // Clusters only record their replication group's ID, but its node's ID is the group's ARN
    const replicationGroupArns: Record<string, string> = {};
    for (const page of replicationGroupPages) {
      for (const group of page._result.ReplicationGroups ?? []) {
        if (group.ReplicationGroupId != null && group.ARN != null) {
          replicationGroupArns[
            scopedKey(page._metadata, group.ReplicationGroupId)
          ] = group.ARN;
        }
      }
    }
    return clusterPages.map((page) => ({
      ...page,
      _subnetGroups: subnetGroups,
      _replicationGroupArns: replicationGroupArns,
    }));
  },

  translate(val) {
    return (val._result.CacheClusters ?? [])
      .filter(
        (cluster) => cluster.ARN != null && cluster.CacheClusterId != null,
      )
      .map((cluster) => ({
        ...cluster,
        ResolvedSubnetGroup:
          cluster.CacheSubnetGroupName != null
            ? val._subnetGroups[
                scopedKey(val._metadata, cluster.CacheSubnetGroupName)
              ]
            : undefined,
        ReplicationGroupArn:
          cluster.ReplicationGroupId != null
            ? val._replicationGroupArns[
                scopedKey(val._metadata, cluster.ReplicationGroupId)
              ] ??
              buildElastiCacheArn(
                "replicationgroup",
                cluster.ReplicationGroupId,
                val._metadata,
              )
            : undefined,
        $metadata: val._metadata,
        $parameters: val._parameters,
      }));
  },

  components: {
    $metadata(val) {
      return {
        version: ElastiCacheClusterEntity.version,
        timestamp: val.$metadata.timestamp,
      };
    },

    $graph(val) {
      // Clusters which are nodes of a replication group are nested under the group's node, whose ID is its ARN.
      // Standalone clusters (Memcached, or a single node Valkey/Redis OSS cluster) sit under the account-region node.
      return {
        id: val.ARN!,
        label: val.CacheClusterId!,
        nodeClass: "visual",
        nodeType: ElastiCacheClusterEntity.nodeType,
        parent:
          val.ReplicationGroupArn ??
          `${val.$metadata.account}-${val.$metadata.region}`,
      };
    },

    $source(val) {
      return {
        command: ElastiCacheClusterEntity.command,
        parameters: val.$parameters,
      };
    },

    tenant(val) {
      return {
        tenantId: val.$metadata.account,
        provider: ElastiCacheClusterEntity.provider,
        partition: val.$metadata.partition,
      };
    },

    location(val) {
      const zones = new Set<string>();
      if (val.PreferredAvailabilityZone != null) {
        zones.add(val.PreferredAvailabilityZone);
      }
      (val.CacheNodes ?? []).forEach((node) => {
        if (node.CustomerAvailabilityZone != null) {
          zones.add(node.CustomerAvailabilityZone);
        }
      });
      return {
        code: val.$metadata.region,
        // Memcached clusters spread across zones report "Multiple"
        zone: Array.from(zones).filter((zone) => zone !== "Multiple"),
      };
    },

    resource(val) {
      return {
        id: val.ARN!,
        name: val.CacheClusterId!,
        category: ElastiCacheClusterEntity.category,
        subcategory: ElastiCacheClusterEntity.subcategory,
        description: val.CacheNodeType,
      };
    },

    audit(val) {
      return {
        createdAt: tryNormalizeDateEpoch(val.CacheClusterCreateTime),
      };
    },

    network(val) {
      return {
        vpc: {
          id: val.ResolvedSubnetGroup?.VpcId,
        },
        securityGroups: (val.SecurityGroups ?? [])
          .map((sg) => sg.SecurityGroupId)
          .filter((sgId): sgId is string => sgId != null),
        targetSubnets: getSubnetIds(val.ResolvedSubnetGroup),
      };
    },

    dns(val) {
      const domains = [
        val.ConfigurationEndpoint?.Address,
        ...(val.CacheNodes ?? []).map((node) => node.Endpoint?.Address),
      ];
      return {
        domains: domains.filter((domain): domain is string => domain != null),
      };
    },

    elasticache(val) {
      return {
        cacheCluster: {
          cacheClusterId: val.CacheClusterId,
          status: val.CacheClusterStatus,
          engine: {
            type: val.Engine,
            version: val.EngineVersion,
          },
          nodeType: val.CacheNodeType,
          numCacheNodes: val.NumCacheNodes,
          replicationGroupId: val.ReplicationGroupId,
          configurationEndpoint: toEndpoint(val.ConfigurationEndpoint),
          cacheNodes: (val.CacheNodes ?? []).map((node) => ({
            cacheNodeId: node.CacheNodeId,
            status: node.CacheNodeStatus,
            endpoint: toEndpoint(node.Endpoint),
            availabilityZone: node.CustomerAvailabilityZone,
          })),
          subnetGroupName: val.CacheSubnetGroupName,
          encryption: {
            atRest: val.AtRestEncryptionEnabled,
            inTransit: val.TransitEncryptionEnabled,
            inTransitMode: val.TransitEncryptionMode,
            authTokenEnabled: val.AuthTokenEnabled,
          },
          snapshotRetentionLimit: val.SnapshotRetentionLimit,
          notificationTopicArn: val.NotificationConfiguration?.TopicArn,
          logDelivery: toLogDelivery(val.LogDeliveryConfigurations),
          networkType: val.NetworkType,
        },
      };
    },
  },
};
