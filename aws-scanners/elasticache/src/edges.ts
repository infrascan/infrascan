import type {
  DescribeCacheClustersCommandOutput,
  DescribeReplicationGroupsCommandOutput,
  LogDeliveryConfiguration,
} from "@aws-sdk/client-elasticache";
import { evaluateSelectorGlobally, formatEdge } from "@infrascan/core";
import type {
  CommandCallMetadata,
  Connector,
  SelectedEdge,
  State,
} from "@infrascan/shared-types";
import { buildElastiCacheArn, buildLogGroupArn } from "./graph/shared";

/**
 * Every node of a replication group reports the group's notification topic, so edges are deduplicated on their
 * source and target.
 */
function dedupeEdges(edges: SelectedEdge[]): SelectedEdge[] {
  const uniqueEdges = new Map<string, SelectedEdge>();
  edges.forEach((edge) => {
    const key = `${edge.source}-${edge.target}`;
    const alreadyAdded = uniqueEdges.has(key);
    if (!alreadyAdded) {
      uniqueEdges.set(key, edge);
    }
  });
  return Array.from(uniqueEdges.values());
}

/**
 * Resource -> CloudWatch log group, for slow and engine logs delivered to CloudWatch Logs.
 * Logs delivered to Kinesis Data Firehose are recorded on the node, but not linked: no scanner records delivery streams.
 */
function getLogDeliveryEdges(
  source: string,
  configs: LogDeliveryConfiguration[] | undefined,
  metadata: CommandCallMetadata,
): SelectedEdge[] {
  const edges: SelectedEdge[] = [];
  (configs ?? []).forEach((config) => {
    const logGroup = config.DestinationDetails?.CloudWatchLogsDetails?.LogGroup;
    if (config.DestinationType === "cloudwatch-logs" && logGroup != null) {
      edges.push(
        formatEdge(source, {
          name: config.LogType ?? "Logs",
          target: buildLogGroupArn(logGroup, metadata),
        }),
      );
    }
  });
  return edges;
}

export async function getEdges(
  stateConnector: Connector,
): Promise<SelectedEdge[]> {
  const replicationGroupState: State<DescribeReplicationGroupsCommandOutput>[] =
    await evaluateSelectorGlobally(
      "ElastiCache|DescribeReplicationGroups|[]",
      stateConnector,
    );
  const clusterState: State<DescribeCacheClustersCommandOutput>[] =
    await evaluateSelectorGlobally(
      "ElastiCache|DescribeCacheClusters|[]",
      stateConnector,
    );

  const edges: SelectedEdge[] = [];
  replicationGroupState.forEach((page) => {
    (page._result.ReplicationGroups ?? []).forEach((group) => {
      if (group.ARN != null) {
        edges.push(
          ...getLogDeliveryEdges(
            group.ARN,
            group.LogDeliveryConfigurations,
            page._metadata,
          ),
        );
      }
    });
  });

  clusterState.forEach((page) => {
    (page._result.CacheClusters ?? []).forEach((cluster) => {
      if (cluster.ARN == null) {
        return;
      }
      // A replication group's settings are reported on each of its nodes, so link them from the group's node
      const source =
        cluster.ReplicationGroupId != null
          ? buildElastiCacheArn(
              "replicationgroup",
              cluster.ReplicationGroupId,
              page._metadata,
            )
          : cluster.ARN;
      const topicArn = cluster.NotificationConfiguration?.TopicArn;
      if (topicArn != null) {
        edges.push(
          formatEdge(source, {
            name: "Notifications",
            target: topicArn,
          }),
        );
      }
      if (cluster.ReplicationGroupId == null) {
        edges.push(
          ...getLogDeliveryEdges(
            cluster.ARN,
            cluster.LogDeliveryConfigurations,
            page._metadata,
          ),
        );
      }
    });
  });
  return dedupeEdges(edges);
}
