import { mkdtempSync } from "fs";
import { env } from "process";
import { join } from "path";
import { tmpdir } from "os";
import t from "tap";
import { mockClient } from "aws-sdk-client-mock";
import { fromProcess } from "@aws-sdk/credential-providers";
import {
  DescribeCacheClustersCommand,
  DescribeCacheSubnetGroupsCommand,
  DescribeReplicationGroupsCommand,
  DescribeServerlessCachesCommand,
} from "@aws-sdk/client-elasticache";
import { generateNodesFromEntity } from "@infrascan/core";
import buildFsConnector from "@infrascan/fs-connector";
import ElastiCacheScanner from ".";
import {
  ElastiCacheClusterEntity,
  ElastiCacheReplicationGroupEntity,
  ElastiCacheServerlessCacheEntity,
  type CacheClusterState,
  type GraphState,
  type ReplicationGroupState,
  type ServerlessCacheState,
} from "./graph";

const stateDirectoryPrefix = "infrascan-test-state-";
const baseDirectory =
  env.DEBUG_STATE != null
    ? stateDirectoryPrefix
    : join(tmpdir(), stateDirectoryPrefix);

const testContext = {
  region: "us-east-1",
  account: "0".repeat(12),
};
const arnPrefix = `arn:aws:elasticache:${testContext.region}:${testContext.account}`;
const regionParent = `${testContext.account}-${testContext.region}`;

t.test(
  "State is pulled correctly from ElastiCache, and formatted as expected",
  async ({ equal, ok, same }) => {
    const connector = buildFsConnector(mkdtempSync(baseDirectory));
    const createdAt = new Date("2026-01-01T00:00:00.000Z");
    const replicationGroupArn = `${arnPrefix}:replicationgroup:sessions`;
    const primaryArn = `${arnPrefix}:cluster:sessions-001`;
    const replicaArn = `${arnPrefix}:cluster:sessions-002`;
    const memcachedArn = `${arnPrefix}:cluster:lookup`;
    const serverlessArn = `${arnPrefix}:serverlesscache:api-cache`;
    const kmsKeyArn = `arn:aws:kms:${testContext.region}:${testContext.account}:key/1234abcd-12ab-34cd-56ef-1234567890ab`;
    const sessionsTopicArn = `arn:aws:sns:${testContext.region}:${testContext.account}:cache-events`;
    const lookupTopicArn = `arn:aws:sns:${testContext.region}:${testContext.account}:lookup-events`;

    const client = ElastiCacheScanner.getClient(fromProcess(), testContext);
    const mockedClient = mockClient(client);

    const memberCluster = (id: string, arn: string, zone: string) => ({
      CacheClusterId: id,
      ARN: arn,
      CacheNodeType: "cache.r7g.large",
      Engine: "valkey",
      EngineVersion: "8.0",
      CacheClusterStatus: "available",
      NumCacheNodes: 1,
      PreferredAvailabilityZone: zone,
      CacheClusterCreateTime: createdAt,
      CacheSubnetGroupName: "cache-subnets",
      SecurityGroups: [{ SecurityGroupId: "sg-sessions", Status: "active" }],
      ReplicationGroupId: "sessions",
      NotificationConfiguration: {
        TopicArn: sessionsTopicArn,
        TopicStatus: "active",
      },
      CacheNodes: [
        {
          CacheNodeId: "0001",
          CacheNodeStatus: "available",
          Endpoint: {
            Address: `${id}.abc123.0001.use1.cache.amazonaws.com`,
            Port: 6379,
          },
          CustomerAvailabilityZone: zone,
        },
      ],
      TransitEncryptionEnabled: true,
      AtRestEncryptionEnabled: true,
    });

    // Cache clusters come back over two pages
    mockedClient
      .on(DescribeCacheClustersCommand, { Marker: undefined })
      .resolves({
        CacheClusters: [
          memberCluster("sessions-001", primaryArn, "us-east-1a"),
          memberCluster("sessions-002", replicaArn, "us-east-1b"),
        ],
        Marker: "page-2",
      });
    mockedClient
      .on(DescribeCacheClustersCommand, { Marker: "page-2" })
      .resolves({
        CacheClusters: [
          {
            CacheClusterId: "lookup",
            ARN: memcachedArn,
            CacheNodeType: "cache.t4g.small",
            Engine: "memcached",
            EngineVersion: "1.6.22",
            CacheClusterStatus: "available",
            NumCacheNodes: 2,
            PreferredAvailabilityZone: "Multiple",
            CacheClusterCreateTime: createdAt,
            ConfigurationEndpoint: {
              Address: "lookup.abc123.cfg.use1.cache.amazonaws.com",
              Port: 11211,
            },
            CacheSubnetGroupName: "cache-subnets",
            SecurityGroups: [
              { SecurityGroupId: "sg-lookup", Status: "active" },
            ],
            NotificationConfiguration: {
              TopicArn: lookupTopicArn,
              TopicStatus: "active",
            },
            CacheNodes: [
              {
                CacheNodeId: "0001",
                CacheNodeStatus: "available",
                Endpoint: {
                  Address: "lookup.abc123.0001.use1.cache.amazonaws.com",
                  Port: 11211,
                },
                CustomerAvailabilityZone: "us-east-1a",
              },
              {
                CacheNodeId: "0002",
                CacheNodeStatus: "available",
                Endpoint: {
                  Address: "lookup.abc123.0002.use1.cache.amazonaws.com",
                  Port: 11211,
                },
                CustomerAvailabilityZone: "us-east-1b",
              },
            ],
            TransitEncryptionEnabled: false,
            AtRestEncryptionEnabled: false,
          },
        ],
      });

    mockedClient.on(DescribeReplicationGroupsCommand).resolves({
      ReplicationGroups: [
        {
          ReplicationGroupId: "sessions",
          ARN: replicationGroupArn,
          Description: "User sessions",
          Status: "available",
          MemberClusters: ["sessions-001", "sessions-002"],
          NodeGroups: [
            {
              NodeGroupId: "0001",
              Status: "available",
              PrimaryEndpoint: {
                Address: "master.sessions.abc123.use1.cache.amazonaws.com",
                Port: 6379,
              },
              ReaderEndpoint: {
                Address: "replica.sessions.abc123.use1.cache.amazonaws.com",
                Port: 6379,
              },
              NodeGroupMembers: [
                {
                  CacheClusterId: "sessions-001",
                  CacheNodeId: "0001",
                  CurrentRole: "primary",
                },
                {
                  CacheClusterId: "sessions-002",
                  CacheNodeId: "0001",
                  CurrentRole: "replica",
                },
              ],
            },
          ],
          AutomaticFailover: "enabled",
          MultiAZ: "enabled",
          ClusterEnabled: false,
          ClusterMode: "disabled",
          CacheNodeType: "cache.r7g.large",
          AuthTokenEnabled: true,
          TransitEncryptionEnabled: true,
          TransitEncryptionMode: "required",
          AtRestEncryptionEnabled: true,
          KmsKeyId: kmsKeyArn,
          SnapshotRetentionLimit: 7,
          DataTiering: "disabled",
          Engine: "valkey",
          ReplicationGroupCreateTime: createdAt,
          LogDeliveryConfigurations: [
            {
              LogType: "slow-log",
              DestinationType: "cloudwatch-logs",
              DestinationDetails: {
                CloudWatchLogsDetails: { LogGroup: "/elasticache/sessions" },
              },
              LogFormat: "json",
              Status: "active",
            },
            {
              LogType: "engine-log",
              DestinationType: "kinesis-firehose",
              DestinationDetails: {
                KinesisFirehoseDetails: { DeliveryStream: "cache-logs" },
              },
              LogFormat: "text",
              Status: "active",
            },
          ],
        },
      ],
    });

    mockedClient.on(DescribeServerlessCachesCommand).resolves({
      ServerlessCaches: [
        {
          ServerlessCacheName: "api-cache",
          ARN: serverlessArn,
          Description: "",
          CreateTime: createdAt,
          Status: "available",
          Engine: "valkey",
          MajorEngineVersion: "8",
          FullEngineVersion: "8.0",
          CacheUsageLimits: {
            DataStorage: { Maximum: 10, Unit: "GB" },
            ECPUPerSecond: { Minimum: 1000, Maximum: 5000 },
          },
          KmsKeyId: kmsKeyArn,
          SecurityGroupIds: ["sg-api"],
          SubnetIds: ["subnet-a", "subnet-b"],
          Endpoint: {
            Address: "api-cache-abc123.serverless.use1.cache.amazonaws.com",
            Port: 6379,
          },
          ReaderEndpoint: {
            Address: "api-cache-abc123.serverless.use1.cache.amazonaws.com",
            Port: 6380,
          },
          SnapshotRetentionLimit: 1,
          DailySnapshotTime: "04:00",
        },
      ],
    });

    mockedClient.on(DescribeCacheSubnetGroupsCommand).resolves({
      CacheSubnetGroups: [
        {
          CacheSubnetGroupName: "cache-subnets",
          VpcId: "vpc-1",
          Subnets: [
            {
              SubnetIdentifier: "subnet-a",
              SubnetAvailabilityZone: { Name: "us-east-1a" },
            },
            {
              SubnetIdentifier: "subnet-b",
              SubnetAvailabilityZone: { Name: "us-east-1b" },
            },
          ],
        },
      ],
    });

    for (const scannerFn of ElastiCacheScanner.getters) {
      await scannerFn(client, connector, testContext);
    }

    const clusterCalls = mockedClient.commandCalls(
      DescribeCacheClustersCommand,
    );
    equal(clusterCalls.length, 2);
    equal(clusterCalls[0]?.args[0].input.ShowCacheNodeInfo, true);
    equal(clusterCalls[1]?.args[0].input.Marker, "page-2");
    equal(
      mockedClient.commandCalls(DescribeReplicationGroupsCommand).length,
      1,
    );
    equal(mockedClient.commandCalls(DescribeServerlessCachesCommand).length, 1);
    equal(
      mockedClient.commandCalls(DescribeCacheSubnetGroupsCommand).length,
      1,
    );

    const nodes: GraphState[] = [];
    for (const entity of ElastiCacheScanner.entities ?? []) {
      for await (const node of generateNodesFromEntity(
        connector,
        testContext,
        entity,
      )) {
        nodes.push(node as unknown as GraphState);
      }
    }

    equal(nodes.length, 5);
    for (const node of nodes) {
      ok(node.$metadata.version);
      equal(node.$graph.nodeClass, "visual");
      equal(node.tenant.tenantId, testContext.account);
      equal(node.tenant.provider, "aws");
      equal(node.location?.code, testContext.region);
      equal(node.resource.category, "elasticache");
      equal(node.audit?.createdAt, createdAt.getTime());
    }

    // Replication group nodes come first, so member clusters can be nested under them
    equal(nodes[0]?.$graph.id, replicationGroupArn);

    const replicationGroup = nodes.find(
      (node) => node.$graph.id === replicationGroupArn,
    ) as ReplicationGroupState | undefined;
    ok(replicationGroup);
    equal(
      replicationGroup?.$graph.nodeType,
      ElastiCacheReplicationGroupEntity.nodeType,
    );
    equal(replicationGroup?.$graph.parent, regionParent);
    equal(replicationGroup?.$graph.label, "sessions");
    equal(replicationGroup?.resource.name, "sessions");
    equal(replicationGroup?.resource.subcategory, "replication-group");
    equal(replicationGroup?.resource.description, "User sessions");
    same(replicationGroup?.location?.zone, ["us-east-1a", "us-east-1b"]);
    equal(replicationGroup?.encryption?.keyId, kmsKeyArn);
    equal(replicationGroup?.network?.vpc?.id, "vpc-1");
    same(replicationGroup?.network?.securityGroups, ["sg-sessions"]);
    same(replicationGroup?.network?.targetSubnets, ["subnet-a", "subnet-b"]);
    same(replicationGroup?.dns?.domains, [
      "master.sessions.abc123.use1.cache.amazonaws.com",
      "replica.sessions.abc123.use1.cache.amazonaws.com",
    ]);
    same(replicationGroup?.elasticache.replicationGroup, {
      replicationGroupId: "sessions",
      status: "available",
      engine: { type: "valkey", version: "8.0" },
      nodeType: "cache.r7g.large",
      clusterMode: "disabled",
      clusterEnabled: false,
      automaticFailover: "enabled",
      multiAZ: "enabled",
      configurationEndpoint: undefined,
      nodeGroups: [
        {
          nodeGroupId: "0001",
          status: "available",
          primaryEndpoint: {
            address: "master.sessions.abc123.use1.cache.amazonaws.com",
            port: 6379,
          },
          readerEndpoint: {
            address: "replica.sessions.abc123.use1.cache.amazonaws.com",
            port: 6379,
          },
          members: ["sessions-001", "sessions-002"],
        },
      ],
      memberClusters: ["sessions-001", "sessions-002"],
      encryption: {
        atRest: true,
        inTransit: true,
        inTransitMode: "required",
        authTokenEnabled: true,
      },
      dataTiering: "disabled",
      snapshotRetentionLimit: 7,
      globalReplicationGroupId: undefined,
      logDelivery: [
        {
          logType: "slow-log",
          destinationType: "cloudwatch-logs",
          destination: "/elasticache/sessions",
          format: "json",
          status: "active",
        },
        {
          logType: "engine-log",
          destinationType: "kinesis-firehose",
          destination: "cache-logs",
          format: "text",
          status: "active",
        },
      ],
    });

    const clusters = nodes.filter(
      (node) => node.$graph.nodeType === ElastiCacheClusterEntity.nodeType,
    ) as CacheClusterState[];
    equal(clusters.length, 3);

    const primary = clusters.find((node) => node.$graph.id === primaryArn);
    ok(primary);
    equal(primary?.$graph.parent, replicationGroupArn);
    equal(primary?.resource.name, "sessions-001");
    equal(primary?.resource.description, "cache.r7g.large");
    same(primary?.location?.zone, ["us-east-1a"]);
    equal(primary?.network?.vpc?.id, "vpc-1");
    same(primary?.network?.securityGroups, ["sg-sessions"]);
    same(primary?.network?.targetSubnets, ["subnet-a", "subnet-b"]);
    same(primary?.dns?.domains, [
      "sessions-001.abc123.0001.use1.cache.amazonaws.com",
    ]);
    equal(primary?.elasticache.cacheCluster.replicationGroupId, "sessions");
    equal(
      primary?.elasticache.cacheCluster.notificationTopicArn,
      sessionsTopicArn,
    );

    const replica = clusters.find((node) => node.$graph.id === replicaArn);
    equal(replica?.$graph.parent, replicationGroupArn);

    const memcached = clusters.find((node) => node.$graph.id === memcachedArn);
    ok(memcached);
    equal(memcached?.$graph.parent, regionParent);
    // "Multiple" is dropped in favour of the zones of each node
    same(memcached?.location?.zone, ["us-east-1a", "us-east-1b"]);
    same(memcached?.network?.securityGroups, ["sg-lookup"]);
    same(memcached?.dns?.domains, [
      "lookup.abc123.cfg.use1.cache.amazonaws.com",
      "lookup.abc123.0001.use1.cache.amazonaws.com",
      "lookup.abc123.0002.use1.cache.amazonaws.com",
    ]);
    same(memcached?.elasticache.cacheCluster, {
      cacheClusterId: "lookup",
      status: "available",
      engine: { type: "memcached", version: "1.6.22" },
      nodeType: "cache.t4g.small",
      numCacheNodes: 2,
      replicationGroupId: undefined,
      configurationEndpoint: {
        address: "lookup.abc123.cfg.use1.cache.amazonaws.com",
        port: 11211,
      },
      cacheNodes: [
        {
          cacheNodeId: "0001",
          status: "available",
          endpoint: {
            address: "lookup.abc123.0001.use1.cache.amazonaws.com",
            port: 11211,
          },
          availabilityZone: "us-east-1a",
        },
        {
          cacheNodeId: "0002",
          status: "available",
          endpoint: {
            address: "lookup.abc123.0002.use1.cache.amazonaws.com",
            port: 11211,
          },
          availabilityZone: "us-east-1b",
        },
      ],
      subnetGroupName: "cache-subnets",
      encryption: {
        atRest: false,
        inTransit: false,
        inTransitMode: undefined,
        authTokenEnabled: undefined,
      },
      snapshotRetentionLimit: undefined,
      notificationTopicArn: lookupTopicArn,
      logDelivery: [],
      networkType: undefined,
    });

    const serverless = nodes.find(
      (node) => node.$graph.id === serverlessArn,
    ) as ServerlessCacheState | undefined;
    ok(serverless);
    equal(
      serverless?.$graph.nodeType,
      ElastiCacheServerlessCacheEntity.nodeType,
    );
    equal(serverless?.$graph.parent, regionParent);
    equal(serverless?.resource.name, "api-cache");
    equal(serverless?.resource.description, undefined);
    equal(serverless?.encryption?.keyId, kmsKeyArn);
    same(serverless?.network?.securityGroups, ["sg-api"]);
    same(serverless?.network?.targetSubnets, ["subnet-a", "subnet-b"]);
    same(serverless?.elasticache.serverlessCache.engine, {
      type: "valkey",
      version: "8.0",
      majorVersion: "8",
    });
    same(serverless?.elasticache.serverlessCache.usageLimits, {
      dataStorage: { minimum: undefined, maximum: 10, unit: "GB" },
      ecpuPerSecond: { minimum: 1000, maximum: 5000 },
    });

    const edges = await ElastiCacheScanner.getEdges!(connector);
    const hasEdge = (source: string, target: string) =>
      edges.some((edge) => edge.source === source && edge.target === target);
    // Replication group -> CloudWatch log group (Firehose delivery is not linked)
    ok(
      hasEdge(
        replicationGroupArn,
        `arn:aws:logs:${testContext.region}:${testContext.account}:log-group:/elasticache/sessions`,
      ),
    );
    // Replication group -> notification topic, reported by both member clusters but linked once
    ok(hasEdge(replicationGroupArn, sessionsTopicArn));
    // Standalone cluster -> notification topic
    ok(hasEdge(memcachedArn, lookupTopicArn));
    equal(edges.length, 3);
    equal(
      edges.find((edge) => edge.target === sessionsTopicArn)?.metadata?.label,
      "Notifications",
    );
  },
);

t.test("No caches returned from ElastiCache", async ({ equal, same }) => {
  const connector = buildFsConnector(mkdtempSync(baseDirectory));
  const client = ElastiCacheScanner.getClient(fromProcess(), testContext);
  const mockedClient = mockClient(client);

  mockedClient.on(DescribeCacheClustersCommand).resolves({ CacheClusters: [] });
  mockedClient
    .on(DescribeReplicationGroupsCommand)
    .resolves({ ReplicationGroups: [] });
  mockedClient
    .on(DescribeServerlessCachesCommand)
    .resolves({ ServerlessCaches: [] });
  mockedClient
    .on(DescribeCacheSubnetGroupsCommand)
    .resolves({ CacheSubnetGroups: [] });

  for (const scannerFn of ElastiCacheScanner.getters) {
    await scannerFn(client, connector, testContext);
  }

  let nodeCount = 0;
  for (const entity of ElastiCacheScanner.entities ?? []) {
    for await (const node of generateNodesFromEntity(
      connector,
      testContext,
      entity,
    )) {
      if (node) nodeCount += 1;
    }
  }
  equal(nodeCount, 0);
  same(await ElastiCacheScanner.getEdges!(connector), []);
});
