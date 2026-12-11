import * as ECS from "@aws-sdk/client-ecs";
import type { ScannerDefinition } from "@infrascan/shared-types";

type ECSClusterFunctions = "ListClusters" | "DescribeClusters";
type ECSServiceFunctions = "ListServices" | "DescribeServices";
type ECSTaskFunctions =
  | "ListTasks"
  | "DescribeTasks"
  | "DescribeTaskDefinition";
export type ECSFunctions =
  | ECSClusterFunctions
  | ECSServiceFunctions
  | ECSTaskFunctions;

const ECSScanner: ScannerDefinition<"ECS", typeof ECS, ECSFunctions> = {
  provider: "aws",
  service: "ecs",
  clientKey: "ECS",
  key: "ECS",
  callPerRegion: true,
  getters: [
    {
      fn: "ListClusters",
      // DescribeClusters takes up to 100 clusters, one page at a time
      parameters: [{ Key: "maxResults", Value: 100 }],
      paginationToken: {
        request: "nextToken",
        response: "nextToken",
      },
    },
    {
      fn: "DescribeClusters",
      parameters: [
        {
          Key: "clusters",
          Selector:
            "ECS|ListClusters|[]._result.clusterArns | [?length(@)>`0`]",
        },
        {
          Key: "include",
          Value: [
            "ATTACHMENTS",
            "SETTINGS",
            "CONFIGURATIONS",
            "STATISTICS",
            "TAGS",
          ],
        },
      ],
    },
    {
      fn: "ListServices",
      parameters: [
        {
          Key: "cluster",
          Selector: "ECS|ListClusters|[]._result.clusterArns[]",
        },
        {
          // DescribeServices takes at most 10 services, and is called once per page
          Key: "maxResults",
          Value: 10,
        },
      ],
      paginationToken: {
        request: "nextToken",
        response: "nextToken",
      },
    },
    {
      fn: "DescribeServices",
      parameters: [
        {
          // Both selectors skip the same empty pages, so each page's services stay paired with its cluster
          Key: "cluster",
          Selector:
            "ECS|ListServices|[?_result.serviceArns]._parameters.cluster",
        },
        {
          Key: "services",
          Selector:
            "ECS|ListServices|[?_result.serviceArns]._result.serviceArns",
        },
        {
          Key: "include",
          Value: ["TAGS"],
        },
      ],
    },
    {
      fn: "ListTasks",
      parameters: [
        {
          Key: "cluster",
          Selector: "ECS|ListClusters|[]._result.clusterArns[]",
        },
        {
          // DescribeTasks takes up to 100 tasks, and is called once per page
          Key: "maxResults",
          Value: 100,
        },
      ],
      paginationToken: {
        request: "nextToken",
        response: "nextToken",
      },
    },
    {
      fn: "DescribeTasks",
      parameters: [
        {
          // Both selectors skip the same empty pages, so each page's tasks stay paired with its cluster
          Key: "cluster",
          Selector:
            "ECS|ListTasks|[?_result.taskArns]._parameters.cluster",
        },
        {
          Key: "tasks",
          Selector:
            "ECS|ListTasks|[?_result.taskArns]._result.taskArns",
        },
      ],
    },
    {
      fn: "DescribeTaskDefinition",
      parameters: [
        {
          Key: "taskDefinition",
          Selector: "ECS|DescribeTasks|[]._result.tasks[].taskDefinitionArn",
        },
        {
          Key: "include",
          Value: ["TAGS"],
        },
      ],
    },
  ],
  iamRoles: [
    "ECS|DescribeTaskDefinition|[]._result.taskDefinition | [].{roleArn:taskRoleArn,executor:taskDefinitionArn}",
    "ECS|DescribeTaskDefinition|[]._result.taskDefinition | [].{roleArn:executionRoleArn,executor:taskDefinitionArn}",
  ],
};

export default ECSScanner;
