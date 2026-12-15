import { EdgeConflictError, Graph } from "@infrascan/core";
import { BaseState, Edge, Node, Readable } from "@infrascan/shared-types";
import t from "tap";
import {
  addEdgeToGraphIfNotExists,
  applyRule,
  reduceGraphWithRules,
  ReducerRule,
  ruleMatcher,
  sharedLocation,
} from "./reducer";

t.test("applyRule regex rule with no match", (tap) => {
  const matches = applyRule(
    {
      regex: /^regex/g,
      id: "regex-test-1",
      service: "a",
    },
    {
      $graph: {
        id: "node-1",
        label: "foobar",
        nodeType: "foobar",
      },
    } as unknown as Readable<Node>,
  );
  tap.equal(matches, false);
  tap.end();
});

t.test("applyRule regex rule with match", (tap) => {
  const matches = applyRule(
    {
      regex: /^regex/g,
      id: "regex-test-1",
      service: "a",
    },
    {
      $graph: {
        id: "regex-1",
        label: "foobar",
        nodeType: "foobar",
      },
    } as unknown as Readable<Node>,
  );
  tap.equal(matches, true);
  tap.end();
});

t.test("applyRule glob rule with no match", (tap) => {
  const matches = applyRule(
    {
      glob: "lambda*",
      id: "glob-test-1",
      service: "a",
    },
    {
      $graph: {
        id: "elb-1",
        label: "first elb",
        nodeType: "elb",
      },
    } as unknown as Readable<Node>,
  );
  tap.equal(matches, false);
  tap.end();
});

t.test("applyRule glob rule with match", (tap) => {
  const matches = applyRule(
    {
      glob: "lambda*",
      id: "glob-test-1",
      service: "a",
    },
    {
      $graph: {
        id: "lambda-1",
        label: "first lambda",
        nodeType: "lambda",
      },
    } as unknown as Readable<Node>,
  );
  tap.equal(matches, true);
  tap.end();
});

t.test("applyRule with invalid rule", (tap) => {
  const invalidRule = {
    reducedNodeSuffix: "glob-test-1",
    id: "glob-test-1",
    service: "a",
  };
  // @ts-expect-error Rule definition is invalid
  const result = applyRule(invalidRule, {
    $graph: {
      id: "lambda-1",
      label: "first lambda",
      nodeType: "lambda",
    },
  });
  tap.equal(result, false);
  tap.end();
});

t.test("addEdgeToGraphIfNotExists swallows conflict errors", (tap) => {
  const mockGraph = {
    addEdge: (edge: Edge) => {
      throw new EdgeConflictError(edge.id);
    },
  };
  // @ts-expect-error Partial graph implementation for test
  addEdgeToGraphIfNotExists(mockGraph, {});
  tap.pass();
  tap.end();
});

t.test("addEdgeToGraphIfNotExists swallows conflict errors", (tap) => {
  const thrownErr = new Error("unexpected error occurred");
  const mockGraph = {
    addEdge: (_: Edge) => {
      throw thrownErr;
    },
  };
  try {
    // @ts-expect-error partial graph implementation for test
    addEdgeToGraphIfNotExists(mockGraph, {});
  } catch (err: unknown) {
    tap.equal(err, thrownErr);
    tap.end();
  }
});

t.test(
  "reduceGraphWithRules collapses the graph per service as expected",
  (tap) => {
    const lambdaRule = {
      id: "lambda-func",
      glob: "function-*",
      service: "lambda",
      reducedNodeSuffix: "lambda-func",
    };

    const s3Rule = {
      id: "serverless-buckets",
      regex: /^serverless-(.)*/,
      service: "s3",
      reducedNodeSuffix: "serverless-buckets",
    };

    const graph = Graph();

    graph.addNode({
      $graph: {
        id: "account",
        label: "account",
        nodeType: "AWS-Account",
      },
      resource: {
        category: "account",
      },
    } as unknown as BaseState<unknown>);

    for (let i = 0; i < 3; i++) {
      graph.addNode({
        $graph: {
          id: `function-${i}`,
          label: `lambda func ${i}`,
          nodeType: "lambda",
          parent: "account",
        },
        resource: {
          category: "lambda",
        },
      } as unknown as BaseState<unknown>);
    }

    for (let i = 0; i < 3; i++) {
      graph.addNode({
        $graph: {
          id: `serverless-${i}`,
          label: `sls bucket ${i}`,
          nodeType: "s3",
          parent: "account",
        },
        resource: {
          category: "s3",
        },
      } as unknown as BaseState<unknown>);
    }

    graph.addNode({
      $graph: {
        id: "ecs-task",
        label: "ecs task",
        nodeType: "ecs",
        parent: "account",
      },
      resource: {
        category: "ecs",
      },
    } as unknown as BaseState<unknown>);

    graph.addEdge({
      metadata: {},
      source: "ecs-task",
      target: "function-1",
    });

    graph.addEdge({
      metadata: {},
      source: "ecs-task",
      target: "serverless-2",
    });

    graph.addEdge({
      metadata: {},
      source: "function-2",
      target: "serverless-0",
    });

    const ruleMap = {
      [lambdaRule.service]: [lambdaRule],
      [s3Rule.service]: [s3Rule],
    };
    reduceGraphWithRules(ruleMap, graph);

    // attempt to retrieve original nodes targetted by reducer
    for (let i = 0; i < 3; i++) {
      tap.equal(graph.getNode(`function-${i}`), undefined);
      tap.equal(graph.getNode(`serverless-${i}`), undefined);
    }

    // ECS task is untouched
    const ecsTask = graph.getNode("ecs-task");
    tap.ok(ecsTask);

    tap.equal(Object.values(ecsTask?.outgoingEdges ?? {}).length, 2);

    const collapsedLambdaNode = graph.getNode(`account-${lambdaRule.id}`);
    tap.ok(collapsedLambdaNode);
    tap.ok(
      collapsedLambdaNode?.incomingEdges[
        `ecs-task-${collapsedLambdaNode.$graph.id}`
      ],
    );

    const collapsedS3Node = graph.getNode(`account-${s3Rule.id}`);
    tap.ok(collapsedS3Node);
    tap.ok(
      collapsedS3Node?.incomingEdges[`ecs-task-${collapsedS3Node.$graph.id}`],
    );

    tap.ok(
      collapsedLambdaNode?.outgoingEdges[
        `${collapsedLambdaNode.$graph.id}-${collapsedS3Node?.$graph?.id}`
      ],
    );

    tap.end();
  },
);

function testNode(id: string, category: string, parent?: string) {
  return {
    $graph: { id, label: id, nodeType: category, parent },
    resource: { id, category },
  } as unknown as BaseState<unknown>;
}

function nodeIds(graph: ReturnType<typeof Graph>): string[] {
  return graph.nodes.map((node) => node.$graph.id).sort();
}

/** An account holding lambda functions fn-0 to fn-{count - 1}. */
function accountWithFunctions(count: number) {
  const graph = Graph();
  graph.addNode(testNode("account", "account"));
  for (let i = 0; i < count; i++) {
    graph.addNode(testNode(`fn-${i}`, "lambda", "account"));
  }
  return graph;
}

t.test(
  "applyRule with a global regex matches every node it is given",
  (tap) => {
    const rule = { id: "fns", regex: /^fn-/g, service: "lambda" };
    const nodes = ["fn-0", "fn-1", "fn-2"].map(
      (id) => ({ $graph: { id } } as unknown as Readable<Node>),
    );
    tap.same(
      nodes.map((node) => applyRule(rule, node)),
      [true, true, true],
    );
    tap.end();
  },
);

t.test(
  "reduceGraphWithRules adds an edge the collapsed nodes share once",
  (tap) => {
    const graph = Graph();
    graph.addNode(testNode("account", "account"));
    graph.addNode(testNode("table", "dynamodb", "account"));
    for (let i = 0; i < 3; i += 1) {
      graph.addNode(testNode(`fn-${i}`, "lambda", "account"));
      graph.addEdge({
        source: `fn-${i}`,
        target: "table",
        name: `edge-${i}`,
        metadata: {},
      });
      graph.addEdge({ source: "table", target: `fn-${i}`, metadata: {} });
    }
    const added: string[] = [];
    const addEdge = graph.addEdge.bind(graph);
    graph.addEdge = (edge) => {
      added.push(`${edge.source}-${edge.target}`);
      addEdge(edge);
    };

    reduceGraphWithRules(
      { lambda: [{ id: "fns", glob: "fn-*", service: "lambda" }] },
      graph,
    );

    tap.same(added, ["account-fns-table", "table-account-fns"]);
    tap.same(
      graph.edges.map((edge) => [edge.id, edge.name]),
      [
        ["account-fns-table", "edge-0"],
        ["table-account-fns", undefined],
      ],
    );
    tap.end();
  },
);

t.test("ruleMatcher tests many ids with one rule", (tap) => {
  const glob = ruleMatcher({ id: "fns", glob: "fn-*", service: "lambda" });
  tap.same(["fn-0", "queue-0", "fn-1"].map(glob), [true, false, true]);
  const regex = ruleMatcher({ id: "fns", regex: /^fn-/g, service: "lambda" });
  tap.same(["fn-0", "fn-1", "queue-0"].map(regex), [true, true, false]);
  tap.end();
});

t.test("reduceGraphWithRules collapses nodes without a parent", (tap) => {
  const graph = Graph();
  graph.addNode(testNode("bucket-0", "s3"));
  graph.addNode(testNode("bucket-1", "s3"));
  reduceGraphWithRules(
    { s3: [{ id: "buckets", glob: "bucket-*", service: "s3" }] },
    graph,
  );
  tap.same(nodeIds(graph), ["buckets"]);
  tap.equal(graph.getNode("buckets")?.$graph.parent, undefined);
  tap.end();
});

t.test("reduceGraphWithRules ignores matches that have children", (tap) => {
  const graph = Graph();
  graph.addNode(testNode("account", "account"));
  graph.addNode(testNode("vpc-0", "ec2", "account"));
  graph.addNode(testNode("vpc-1", "ec2", "account"));
  graph.addNode(testNode("subnet-0", "ec2", "vpc-0"));
  graph.addNode(testNode("subnet-1", "ec2", "vpc-1"));
  reduceGraphWithRules(
    { ec2: [{ id: "vpcs", glob: "vpc-*", service: "ec2" }] },
    graph,
  );
  tap.same(nodeIds(graph), [
    "account",
    "subnet-0",
    "subnet-1",
    "vpc-0",
    "vpc-1",
  ]);
  tap.end();
});

t.test("reduceGraphWithRules leaves a single match alone", (tap) => {
  const graph = accountWithFunctions(3);
  reduceGraphWithRules(
    { lambda: [{ id: "one", glob: "fn-2", service: "lambda" }] },
    graph,
  );
  tap.same(nodeIds(graph), ["account", "fn-0", "fn-1", "fn-2"]);
  tap.end();
});

t.test(
  "reduceGraphWithRules applies overlapping rules in order, the first collapsing shared matches",
  (tap) => {
    const graph = accountWithFunctions(4);
    reduceGraphWithRules(
      {
        lambda: [
          { id: "all", glob: "fn-*", service: "lambda" },
          { id: "low", regex: /^fn-[01]$/, service: "lambda" },
        ],
      },
      graph,
    );
    tap.same(nodeIds(graph), ["account", "account-all"]);
    tap.equal(graph.getNode("account-all")?.tags?.[0]?.value, "4");
    tap.end();
  },
);

t.test(
  "reduceGraphWithRules keeps edge metadata and drops edges within the collapsed group",
  (tap) => {
    const graph = accountWithFunctions(2);
    graph.addNode(testNode("table", "dynamodb", "account"));
    graph.addEdge({ source: "fn-0", target: "fn-1", metadata: {} });
    graph.addEdge({
      name: "reads",
      source: "fn-0",
      target: "table",
      metadata: { roleArn: "role-0" },
    });
    reduceGraphWithRules(
      { lambda: [{ id: "fns", glob: "fn-*", service: "lambda" }] },
      graph,
    );
    tap.same(
      graph.edges.map((edge) => [edge.id, edge.name, edge.metadata]),
      [["account-fns-table", "reads", { roleArn: "role-0" }]],
    );
    tap.end();
  },
);

t.test(
  "reduceGraphWithRules removes collapsed nodes from their parent's children",
  (tap) => {
    const graph = accountWithFunctions(2);
    reduceGraphWithRules(
      { lambda: [{ id: "fns", glob: "fn-*", service: "lambda" }] },
      graph,
    );
    tap.same(Object.keys(graph.getNode("account")?.children ?? {}), [
      "account-fns",
    ]);
    tap.end();
  },
);

function locatedNode(location?: { code: string; zone?: string[] }) {
  return { location } as unknown as Readable<Node>;
}

t.test("sharedLocation unions the zones of nodes in one region", (tap) => {
  tap.same(
    sharedLocation([
      locatedNode({ code: "us-east-1", zone: ["us-east-1b"] }),
      locatedNode({ code: "us-east-1", zone: ["us-east-1a", "us-east-1b"] }),
      locatedNode({ code: "us-east-1" }),
    ]),
    { code: "us-east-1", zone: ["us-east-1a", "us-east-1b"] },
  );
  tap.same(
    sharedLocation([
      locatedNode({ code: "us-east-1" }),
      locatedNode({ code: "us-east-1" }),
    ]),
    { code: "us-east-1" },
  );
  tap.end();
});

t.test(
  "sharedLocation is undefined unless every node is in the same region",
  (tap) => {
    tap.equal(
      sharedLocation([
        locatedNode({ code: "us-east-1" }),
        locatedNode({ code: "eu-west-1" }),
      ]),
      undefined,
    );
    tap.equal(
      sharedLocation([locatedNode({ code: "us-east-1" }), locatedNode()]),
      undefined,
    );
    tap.equal(sharedLocation([locatedNode(), locatedNode()]), undefined);
    tap.end();
  },
);

t.test(
  "reduceGraphWithRules gives the collapsed node its members' location",
  (tap) => {
    const graph = Graph();
    graph.addNode(testNode("account", "account"));
    ["a", "b"].forEach((zone, i) => {
      graph.addNode({
        ...testNode(`fn-${i}`, "lambda", "account"),
        location: { code: "us-east-1", zone: [`us-east-1${zone}`] },
      } as unknown as BaseState<unknown>);
    });
    reduceGraphWithRules(
      { lambda: [{ id: "fns", glob: "fn-*", service: "lambda" }] },
      graph,
    );
    tap.same(graph.getNode("account-fns")?.location, {
      code: "us-east-1",
      zone: ["us-east-1a", "us-east-1b"],
    });
    tap.end();
  },
);
