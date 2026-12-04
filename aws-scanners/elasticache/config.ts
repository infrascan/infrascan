import * as ElastiCache from "@aws-sdk/client-elasticache";
import type { ScannerDefinition } from "@infrascan/shared-types";

export type ElastiCacheFunctions =
  | "DescribeCacheClusters"
  | "DescribeReplicationGroups"
  | "DescribeServerlessCaches"
  | "DescribeCacheSubnetGroups";

const ElastiCacheScanner: ScannerDefinition<
  "ElastiCache",
  typeof ElastiCache,
  ElastiCacheFunctions
> = {
  provider: "aws",
  service: "elasticache",
  clientKey: "ElastiCache",
  key: "ElastiCache",
  callPerRegion: true,
  getters: [
    {
      fn: "DescribeCacheClusters",
      parameters: [
        {
          // Includes each node's endpoint and availability zone
          Key: "ShowCacheNodeInfo",
          Value: true,
        },
      ],
      paginationToken: {
        request: "Marker",
        response: "Marker",
      },
    },
    {
      fn: "DescribeReplicationGroups",
      paginationToken: {
        request: "Marker",
        response: "Marker",
      },
    },
    {
      fn: "DescribeServerlessCaches",
      paginationToken: {
        request: "NextToken",
        response: "NextToken",
      },
    },
    {
      fn: "DescribeCacheSubnetGroups",
      paginationToken: {
        request: "Marker",
        response: "Marker",
      },
    },
  ],
};

export default ElastiCacheScanner;
