import { Graph } from "@infrascan/core";
import type {
  BaseState,
  Graph as GraphType,
  NodeClass,
} from "@infrascan/shared-types";
import {
  serializeGraph as serializeInformational,
  type InformationalGraph,
} from "@infrascan/informational-serializer";
import cytoscape from "cytoscape";
import t from "tap";
import {
  serializeGraph,
  serializeInformationalGraph,
  type CytoscapeGraph,
} from "./index";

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

t.test("leaves out a node's parent when it is itself", async (t) => {
  const account = serializeGraph(buildGraph()).find(
    (element) => element.group === "nodes" && element.data.id === ACCOUNT,
  );
  t.notOk(account?.data && "parent" in account.data);
});

t.test(
  "emits the same elements for a graph and its informational graph",
  async (t) => {
    const graph = buildGraph();
    t.same(
      serializeInformationalGraph(serializeInformational(graph)),
      serializeGraph(graph),
    );
  },
);

const REGION = `${ACCOUNT}-eu-west-1`;
const VPC = "vpc-0c1d";
const SUBNET = "subnet-0e1f";
const QUEUE_ARN = "arn:aws:sqs:eu-west-1:123456789012:jobs";

function informationalNode(
  id: string,
  {
    nodeClass = "visual",
    parent,
    region,
    tags,
  }: {
    nodeClass?: NodeClass;
    parent?: string;
    region?: string;
    tags?: { key: string; value: string }[];
  } = {},
): InformationalGraph["nodes"][number] {
  return {
    $metadata: { version: "0.1.0", timestamp: 1 },
    $graph: { id, label: id, nodeType: "test", nodeClass, parent },
    tenant: { provider: "aws", tenantId: ACCOUNT },
    ...(region == null ? {} : { location: { code: region } }),
    resource: { id, name: id, category: "test" },
    ...(tags == null ? {} : { tags }),
  } as InformationalGraph["nodes"][number];
}

/**
 * A view as the MCP view tools build one: a reduce collapsed two functions
 * into one node in the region, and hide-isolated took the VPC that held the
 * subnet out, but not the queue's region, which it falls back to.
 */
function buildView(): InformationalGraph {
  return {
    nodes: [
      informationalNode(ACCOUNT),
      informationalNode(REGION, { parent: ACCOUNT }),
      informationalNode(`${REGION}-workers`, {
        parent: REGION,
        tags: [{ key: "workers::count", value: "2" }],
      }),
      // Its region is not in the graph: hide-isolated took it out.
      informationalNode(QUEUE_ARN, { region: "us-east-1" }),
      // Its parent was removed.
      informationalNode(SUBNET, { parent: VPC }),
      informationalNode(SECURITY_GROUP, {
        nodeClass: "informational",
        parent: REGION,
      }),
      // Its parent is informational, so not emitted.
      informationalNode("eni-0a2b", { parent: SECURITY_GROUP }),
    ],
    edges: [
      {
        id: "workers-jobs",
        name: "reads",
        source: `${REGION}-workers`,
        target: QUEUE_ARN,
        metadata: { label: "sqs:ReceiveMessage" },
      },
      {
        id: "workers-sg",
        name: "uses",
        source: `${REGION}-workers`,
        target: SECURITY_GROUP,
        metadata: {},
      },
      {
        id: "subnet-vpc",
        name: "in",
        source: SUBNET,
        target: VPC,
        metadata: {},
      },
    ],
  };
}

function nodesById(elements: CytoscapeGraph[]) {
  return new Map(
    elements.flatMap((element) =>
      element.group === "nodes" ? [[element.data.id, element.data]] : [],
    ),
  );
}

t.test("serializes a view of an informational graph", async (t) => {
  const elements = serializeInformationalGraph(buildView());
  const nodes = nodesById(elements);

  t.same(
    [...nodes.keys()],
    [ACCOUNT, REGION, `${REGION}-workers`, QUEUE_ARN, SUBNET, "eni-0a2b"],
    "emits the visual nodes, in order",
  );
  t.equal(nodes.get(REGION)?.parent, ACCOUNT);
  t.equal(nodes.get(`${REGION}-workers`)?.parent, REGION);
  t.same(
    nodes.get(`${REGION}-workers`)?.tags,
    [{ key: "workers::count", value: "2" }],
    "keeps a collapsed node's count tag",
  );
  [QUEUE_ARN, SUBNET, "eni-0a2b"].forEach((id) => {
    t.notOk(
      "parent" in (nodes.get(id) ?? {}),
      `${id}: leaves out a parent that is not emitted`,
    );
  });

  t.same(
    elements.flatMap((element) =>
      element.group === "edges" ? [element.data] : [],
    ),
    [
      {
        id: "workers-jobs",
        name: "reads",
        source: `${REGION}-workers`,
        target: QUEUE_ARN,
        metadata: { label: "sqs:ReceiveMessage" },
      },
    ],
    "keeps only edges between emitted nodes",
  );
});

t.test("leaves the informational graph unchanged", async (t) => {
  const view = buildView();
  const before = structuredClone(view);
  serializeInformationalGraph(view);
  t.same(view, before);
});

t.test("builds a Cytoscape graph that keeps every element", async (t) => {
  const elements = serializeInformationalGraph(buildView());
  const cy = cytoscape({ headless: true, elements });
  t.equal(cy.elements().length, elements.length);
  t.same(
    cy
      .$id(`${REGION}-workers`)
      .parent()
      .map((node) => node.id()),
    [REGION],
  );
  t.ok(cy.$id(SUBNET).isOrphan());
});
