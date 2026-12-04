import {
  ElastiCacheReplicationGroupEntity,
  type ReplicationGroupState,
} from "./replication-group";
import { ElastiCacheClusterEntity, type CacheClusterState } from "./cluster";
import {
  ElastiCacheServerlessCacheEntity,
  type ServerlessCacheState,
} from "./serverless-cache";

export {
  ElastiCacheReplicationGroupEntity,
  type ReplicationGroupState,
  type ReplicationGroupDetails,
  type NodeGroupDetails,
  type MemberSummary,
} from "./replication-group";
export {
  ElastiCacheClusterEntity,
  type CacheClusterState,
  type CacheClusterDetails,
  type CacheNodeDetails,
} from "./cluster";
export {
  ElastiCacheServerlessCacheEntity,
  type ServerlessCacheState,
  type ServerlessCacheDetails,
  type ServerlessCacheLimits,
} from "./serverless-cache";
export type {
  CacheEndpoint,
  EncryptionDetails,
  EngineDetails,
  LogDelivery,
} from "./shared";

export type GraphState =
  | ReplicationGroupState
  | CacheClusterState
  | ServerlessCacheState;

/**
 * Order matters: clusters which are nodes of a replication group use the group's node as their parent, so
 * replication group nodes must be added to the graph before cluster nodes.
 */
export const entities = [
  ElastiCacheReplicationGroupEntity,
  ElastiCacheClusterEntity,
  ElastiCacheServerlessCacheEntity,
];
