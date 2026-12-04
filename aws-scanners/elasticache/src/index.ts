import { ElastiCacheClient } from "@aws-sdk/client-elasticache";
import type { ServiceModule } from "@infrascan/shared-types";
import { getClient } from "./generated/client";
import {
  DescribeCacheClusters,
  DescribeReplicationGroups,
  DescribeServerlessCaches,
  DescribeCacheSubnetGroups,
} from "./generated/getters";
import { getEdges } from "./edges";
import { entities } from "./graph";

const ElastiCacheScanner: ServiceModule<ElastiCacheClient, "aws"> = {
  provider: "aws",
  service: "elasticache",
  key: "ElastiCache",
  getClient,
  callPerRegion: true,
  getters: [
    DescribeCacheClusters,
    DescribeReplicationGroups,
    DescribeServerlessCaches,
    DescribeCacheSubnetGroups,
  ],
  getEdges,
  entities,
};

export type {
  GraphState,
  ReplicationGroupState,
  ReplicationGroupDetails,
  NodeGroupDetails,
  CacheClusterState,
  CacheClusterDetails,
  CacheNodeDetails,
  ServerlessCacheState,
  ServerlessCacheDetails,
  ServerlessCacheLimits,
  CacheEndpoint,
  EncryptionDetails,
  EngineDetails,
  LogDelivery,
} from "./graph";

export default ElastiCacheScanner;
