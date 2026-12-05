import type {
  DescribeCacheClustersCommandInput,
  DescribeCacheClustersCommandOutput,
  DescribeReplicationGroupsCommandInput,
  DescribeReplicationGroupsCommandOutput,
  ReplicationGroup,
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
  getSubnetGroups,
  getSubnetIds,
  scopedKey,
  toEndpoint,
  toLogDelivery,
} from "./shared";

export interface NodeGroupDetails {
  nodeGroupId?: string;
  status?: string;
  primaryEndpoint?: CacheEndpoint;
  readerEndpoint?: CacheEndpoint;
  /**
   * The cache cluster IDs of the nodes in this node group (shard)
   */
  members: string[];
}

export interface ReplicationGroupDetails {
  replicationGroupId?: string;
  status?: string;
  engine: EngineDetails;
  nodeType?: string;
  /**
   * enabled, disabled or compatible
   */
  clusterMode?: string;
  clusterEnabled?: boolean;
  automaticFailover?: string;
  multiAZ?: string;
  configurationEndpoint?: CacheEndpoint;
  nodeGroups: NodeGroupDetails[];
  memberClusters: string[];
  encryption: EncryptionDetails;
  dataTiering?: string;
  snapshotRetentionLimit?: number;
  globalReplicationGroupId?: string;
  logDelivery: LogDelivery[];
}

export type ReplicationGroupState =
  BaseState<DescribeReplicationGroupsCommandInput> & {
    elasticache: { replicationGroup: ReplicationGroupDetails };
  };

/**
 * Network and engine details of a replication group's member clusters. Replication groups don't report their
 * subnet group, security groups, availability zones or engine version themselves.
 */
export interface MemberSummary {
  engineVersion?: string;
  securityGroups: string[];
  subnetIds: string[];
  vpcId?: string;
  zones: string[];
}

type ReplicationGroupPage = Serialized<
  State<
    DescribeReplicationGroupsCommandOutput,
    DescribeReplicationGroupsCommandInput
  >
>;
type CacheClusterPage = Serialized<
  State<DescribeCacheClustersCommandOutput, DescribeCacheClustersCommandInput>
>;

type ReplicationGroupPageWithMembers = State<
  DescribeReplicationGroupsCommandOutput,
  DescribeReplicationGroupsCommandInput
> & {
  _members: Record<string, MemberSummary>;
};

type ReplicationGroupWithContext = WithCallContext<
  ReplicationGroup,
  DescribeReplicationGroupsCommandInput
> & {
  Members: MemberSummary;
};

function unique(values: (string | undefined)[]): string[] {
  return Array.from(
    new Set(values.filter((value): value is string => value != null)),
  );
}

export const ElastiCacheReplicationGroupEntity: TranslatedEntity<
  ReplicationGroupState,
  ReplicationGroupPageWithMembers,
  ReplicationGroupWithContext
> = {
  version: "0.1.0",
  debugLabel: "elasticache-replication-group",
  provider: "aws",
  command: "DescribeReplicationGroups",
  category: "elasticache",
  subcategory: "replication-group",
  nodeType: "elasticache-replication-group",
  selector: "ElastiCache|DescribeReplicationGroups|[]",

  async getState(state, context) {
    const replicationGroupPages = await evaluateSelector<ReplicationGroupPage>(
      context.account,
      context.region,
      ElastiCacheReplicationGroupEntity.selector,
      state,
    );
    const clusterPages = await evaluateSelector<CacheClusterPage>(
      context.account,
      context.region,
      "ElastiCache|DescribeCacheClusters|[]",
      state,
    );
    const subnetGroups = await getSubnetGroups(
      context.account,
      context.region,
      state,
    );

    const members: Record<string, MemberSummary> = {};
    for (const page of clusterPages) {
      const memberClusters = (page._result.CacheClusters ?? []).filter(
        (cluster) => cluster.ReplicationGroupId != null,
      );
      for (const cluster of memberClusters) {
        const key = scopedKey(page._metadata, cluster.ReplicationGroupId!);
        const subnetGroup =
          cluster.CacheSubnetGroupName != null
            ? subnetGroups[
                scopedKey(page._metadata, cluster.CacheSubnetGroupName)
              ]
            : undefined;
        const summary = members[key] ?? {
          securityGroups: [],
          subnetIds: [],
          zones: [],
        };
        members[key] = {
          engineVersion: summary.engineVersion ?? cluster.EngineVersion,
          securityGroups: unique([
            ...summary.securityGroups,
            ...(cluster.SecurityGroups ?? []).map((sg) => sg.SecurityGroupId),
          ]),
          subnetIds: unique([
            ...summary.subnetIds,
            ...getSubnetIds(subnetGroup),
          ]),
          vpcId: summary.vpcId ?? subnetGroup?.VpcId,
          zones: unique([...summary.zones, cluster.PreferredAvailabilityZone]),
        };
      }
    }
    return replicationGroupPages.map((page) => ({
      ...page,
      _members: members,
    }));
  },

  translate(val) {
    return (val._result.ReplicationGroups ?? [])
      .filter((group) => group.ARN != null && group.ReplicationGroupId != null)
      .map((group) => ({
        ...group,
        Members: val._members[
          scopedKey(val._metadata, group.ReplicationGroupId!)
        ] ?? { securityGroups: [], subnetIds: [], zones: [] },
        $metadata: val._metadata,
        $parameters: val._parameters,
      }));
  },

  components: {
    $metadata(val) {
      return {
        version: ElastiCacheReplicationGroupEntity.version,
        timestamp: val.$metadata.timestamp,
      };
    },

    $graph(val) {
      return {
        id: val.ARN!,
        label: val.ReplicationGroupId!,
        nodeClass: "visual",
        nodeType: ElastiCacheReplicationGroupEntity.nodeType,
        parent: `${val.$metadata.account}-${val.$metadata.region}`,
      };
    },

    $source(val) {
      return {
        command: ElastiCacheReplicationGroupEntity.command,
        parameters: val.$parameters,
      };
    },

    tenant(val) {
      return {
        tenantId: val.$metadata.account,
        provider: ElastiCacheReplicationGroupEntity.provider,
        partition: val.$metadata.partition,
      };
    },

    location(val) {
      return {
        code: val.$metadata.region,
        zone: val.Members.zones,
      };
    },

    resource(val) {
      return {
        id: val.ARN!,
        name: val.ReplicationGroupId!,
        category: ElastiCacheReplicationGroupEntity.category,
        subcategory: ElastiCacheReplicationGroupEntity.subcategory,
        description: val.Description || undefined,
      };
    },

    audit(val) {
      return {
        createdAt: tryNormalizeDateEpoch(val.ReplicationGroupCreateTime),
      };
    },

    encryption(val) {
      return {
        keyId: val.KmsKeyId,
      };
    },

    network(val) {
      return {
        vpc: {
          id: val.Members.vpcId,
        },
        securityGroups: val.Members.securityGroups,
        targetSubnets: val.Members.subnetIds,
      };
    },

    dns(val) {
      const domains = [
        val.ConfigurationEndpoint?.Address,
        ...(val.NodeGroups ?? []).reduce<(string | undefined)[]>(
          (addresses, nodeGroup) =>
            addresses.concat(
              nodeGroup.PrimaryEndpoint?.Address,
              nodeGroup.ReaderEndpoint?.Address,
            ),
          [],
        ),
      ];
      return {
        domains: unique(domains),
      };
    },

    elasticache(val) {
      return {
        replicationGroup: {
          replicationGroupId: val.ReplicationGroupId,
          status: val.Status,
          engine: {
            type: val.Engine,
            version: val.Members.engineVersion,
          },
          nodeType: val.CacheNodeType,
          clusterMode: val.ClusterMode,
          clusterEnabled: val.ClusterEnabled,
          automaticFailover: val.AutomaticFailover,
          multiAZ: val.MultiAZ,
          configurationEndpoint: toEndpoint(val.ConfigurationEndpoint),
          nodeGroups: (val.NodeGroups ?? []).map((nodeGroup) => ({
            nodeGroupId: nodeGroup.NodeGroupId,
            status: nodeGroup.Status,
            primaryEndpoint: toEndpoint(nodeGroup.PrimaryEndpoint),
            readerEndpoint: toEndpoint(nodeGroup.ReaderEndpoint),
            members: unique(
              (nodeGroup.NodeGroupMembers ?? []).map(
                (member) => member.CacheClusterId,
              ),
            ),
          })),
          memberClusters: val.MemberClusters ?? [],
          encryption: {
            atRest: val.AtRestEncryptionEnabled,
            inTransit: val.TransitEncryptionEnabled,
            inTransitMode: val.TransitEncryptionMode,
            authTokenEnabled: val.AuthTokenEnabled,
          },
          dataTiering: val.DataTiering,
          snapshotRetentionLimit: val.SnapshotRetentionLimit,
          globalReplicationGroupId:
            val.GlobalReplicationGroupInfo?.GlobalReplicationGroupId,
          logDelivery: toLogDelivery(val.LogDeliveryConfigurations),
        },
      };
    },
  },
};
