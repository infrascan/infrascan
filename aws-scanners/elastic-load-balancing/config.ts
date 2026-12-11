import * as ElasticLoadBalancing from "@aws-sdk/client-elastic-load-balancing-v2";
import type { ScannerDefinition } from "@infrascan/shared-types";

export type ElasticLoadBalancingFunctions =
  | "DescribeLoadBalancers"
  | "DescribeTargetGroups"
  | "DescribeListeners"
  | "DescribeRules"
  | "DescribeSSLPolicies";
const ElasticLoadBalancingScanner: ScannerDefinition<
  "ElasticLoadBalancingV2",
  typeof ElasticLoadBalancing,
  ElasticLoadBalancingFunctions
> = {
  provider: "aws",
  service: "elastic-load-balancing-v2",
  clientKey: "ElasticLoadBalancingV2",
  key: "ELB",
  callPerRegion: true,
  getters: [
    {
      fn: "DescribeLoadBalancers",
      paginationToken: {
        request: "Marker",
        response: "NextMarker",
      },
    },
    {
      fn: "DescribeTargetGroups",
      parameters: [
        {
          Key: "LoadBalancerArn",
          Selector:
            "ElasticLoadBalancingV2|DescribeLoadBalancers|[]._result.LoadBalancers[].LoadBalancerArn",
        },
      ],
      paginationToken: {
        request: "Marker",
        response: "NextMarker",
      },
    },
    {
      fn: "DescribeListeners",
      parameters: [
        {
          Key: "LoadBalancerArn",
          Selector:
            "ElasticLoadBalancingV2|DescribeLoadBalancers|[]._result.LoadBalancers[].LoadBalancerArn",
        },
      ],
      paginationToken: {
        request: "Marker",
        response: "NextMarker",
      },
    },
    {
      fn: "DescribeRules",
      parameters: [
        {
          Key: "ListenerArn",
          Selector:
            "ElasticLoadBalancingV2|DescribeListeners|[]._result.Listeners[].ListenerArn",
        },
      ],
      paginationToken: {
        request: "Marker",
        response: "NextMarker",
      },
    },
    {
      fn: "DescribeSSLPolicies",
      paginationToken: {
        request: "Marker",
        response: "NextMarker",
      },
    },
  ],
};

export default ElasticLoadBalancingScanner;
