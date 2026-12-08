import { Graph } from "@infrascan/core";
import type {
  BaseState,
  Graph as GraphType,
  NodeClass,
} from "@infrascan/shared-types";
import t from "tap";
import { serializeGraph } from "./index";

const ACCOUNT = "123456789012";
const LAMBDA_ARN = "arn:aws:lambda:eu-west-1:123456789012:function:api";
const BUCKET_ARN = "arn:aws:s3:::assets";
const SECURITY_GROUP = "sg-0a1b";

function baseNode(
  id: string,
  nodeClass: NodeClass,
  parent: string | undefined,
): BaseState {
  return {
    $metadata: { version: "0.1.0", timestamp: 1 },
    $graph: { id, label: id, nodeType: "test", nodeClass, parent },
    tenant: { provider: "aws", tenantId: ACCOUNT },
    resource: { id, name: id, category: "test" },
  } as BaseState;
}

function buildGraph(): GraphType {
  const graph = Graph();
  graph.addNode(baseNode(ACCOUNT, "visual", undefined));
  graph.addNode(baseNode(LAMBDA_ARN, "visual", ACCOUNT));
  graph.addNode(baseNode(BUCKET_ARN, "visual", ACCOUNT));
  graph.addNode(baseNode(SECURITY_GROUP, "informational", ACCOUNT));
  graph.addEdge({
    source: LAMBDA_ARN,
    target: BUCKET_ARN,
    name: "reads",
    metadata: {},
  });
  graph.addEdge({
    source: LAMBDA_ARN,
    target: SECURITY_GROUP,
    name: "uses",
    metadata: {},
  });
  graph.addEdge({
    source: SECURITY_GROUP,
    target: BUCKET_ARN,
    name: "allows",
    metadata: {},
  });
  return graph;
}

t.test("only emits visual nodes", async (t) => {
  const nodeIds = serializeGraph(buildGraph())
    .filter((element) => element.group === "nodes")
    .map((element) => element.data.id);
  t.same(nodeIds, [ACCOUNT, LAMBDA_ARN, BUCKET_ARN]);
});

t.test("drops edges whose source or target is not emitted", async (t) => {
  const edges = serializeGraph(buildGraph()).filter(
    (element) => element.group === "edges",
  );
  t.same(
    edges.map(({ data }) => [data.source, data.target]),
    [[LAMBDA_ARN, BUCKET_ARN]],
  );
});
