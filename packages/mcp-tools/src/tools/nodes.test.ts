import { test } from "tap";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Node } from "@infrascan/informational-serializer";
import { MAX_IDS, registerGetInfrastructureEntities } from "./nodes";
import {
  makeNode,
  makeState,
  resolveTo,
  callTool,
  TEST_GRAPH,
} from "./test-helpers";

function makeServer(nodes: Node[]) {
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerGetInfrastructureEntities(server, resolveTo(makeState(nodes)));
  return server;
}

/** A node of `nodeType` keyed by `id` and labelled `label`. */
function typed(
  nodeType: string,
  id: string,
  label: string,
  overrides: Record<string, unknown> = {},
): Node {
  const node = makeNode(id, label, overrides as Partial<Node>);
  return { ...node, $graph: { ...node.$graph, nodeType, label } };
}

interface Response {
  nodes: Node[];
  notFound?: string[];
}

const ids = (response: unknown) =>
  (response as Response).nodes.map((node) => node.resource.id);

const LAMBDA = "arn:aws:lambda:us-east-1:123456789012:function:api";
const SUBNET = "arn:aws:ec2:us-east-1:123456789012:subnet/subnet-abc";

test("get_infrastructure_entities — returns full nodes by resource id or VPC short id, and lists the misses", async (t) => {
  const server = makeServer([
    typed("lambda-function", LAMBDA, "api"),
    typed("ec2-subnet", SUBNET, "subnet-abc"),
    typed("ec2-route-table", "rtb-1", "rtb-1", {
      routeTable: { main: true, routes: [] },
    }),
    typed("ec2-route-table", "rtb-2", "rtb-2"),
  ]);

  const result = (await callTool(server, "get_infrastructure_entities", {
    graph: TEST_GRAPH,
    ids: [LAMBDA, "subnet-abc", " rtb-1", "sg-missing"],
  })) as Response;

  t.same(ids(result), [LAMBDA, SUBNET, "rtb-1"]);
  t.match(result.nodes[2], { routeTable: { main: true } }, "full node");
  t.same(result.notFound, ["sg-missing"]);
});

test("get_infrastructure_entities — matches ids exactly, never by substring", async (t) => {
  const server = makeServer([
    typed("ec2-security-group", "sg-aaa111", "sg-aaa111"),
    typed("ec2-security-group", "sg-bbb", "sg-bbb"),
  ]);

  const result = await callTool(server, "get_infrastructure_entities", {
    graph: TEST_GRAPH,
    ids: ["sg-aaa", "sg-bbb"],
  });

  t.same(ids(result), ["sg-bbb"]);
  t.same((result as Response).notFound, ["sg-aaa"]);
});

test("get_infrastructure_entities — does not match a non-VPC node by its label", async (t) => {
  const server = makeServer([typed("lambda-function", LAMBDA, "api")]);

  const result = await callTool(server, "get_infrastructure_entities", {
    graph: TEST_GRAPH,
    ids: ["api"],
  });

  t.match(result as string, /No nodes found for api/);
});

test("get_infrastructure_entities — rejects more than the maximum number of ids", async (t) => {
  const server = makeServer([]);
  await t.rejects(
    callTool(server, "get_infrastructure_entities", {
      graph: TEST_GRAPH,
      ids: Array.from({ length: MAX_IDS + 1 }, (_, i) => `id-${i}`),
    }),
  );
});
