import { test } from "tap";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerGraphFilters } from "./graph";
import {
  makeNode,
  makeState,
  resolveTo,
  callTool,
  TEST_GRAPH,
  callToolResult,
} from "./test-helpers";
import type { Node } from "@infrascan/informational-serializer";
import type { InformationalGraph } from "@infrascan/informational-serializer";

type Edge = InformationalGraph["edges"][number];

function edge(id: string, source: string, target: string): Edge {
  return { id, name: id, source, target, metadata: {} } as Edge;
}

function makeServer(nodes: Node[] = []) {
  const state = makeState(nodes);
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerGraphFilters(server, resolveTo(state));
  return server;
}

// ---------------------------------------------------------------------------
// get_neighbouring_node_ids
// ---------------------------------------------------------------------------

test("get_neighbouring_node_ids — returns direct neighbours at depth 1", async (t) => {
  const a = makeNode("arn:a", "node-a");
  const b = makeNode("arn:b", "node-b");
  const c = makeNode("arn:c", "node-c");

  const state = makeState([a, b, c], [edge("e1", "arn:a", "arn:b")]);
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerGraphFilters(server, resolveTo(state));

  const result = await callTool(server, "get_neighbouring_node_ids", {
    graph: TEST_GRAPH,
    id: "arn:a",
    depth: 1,
  });

  t.same(result, { ids: ["arn:a", "arn:b"] }, "the node and its neighbour");
});

test("get_neighbouring_node_ids — follows edges in both directions up to depth", async (t) => {
  // a -> b <- c -> d: from a, c is two steps away and d is three.
  const nodes = ["a", "b", "c", "d"].map((n) => makeNode(`arn:${n}`, n));
  const state = makeState(nodes, [
    edge("e1", "arn:a", "arn:b"),
    edge("e2", "arn:c", "arn:b"),
    edge("e3", "arn:c", "arn:d"),
  ]);
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerGraphFilters(server, resolveTo(state));

  const result = await callTool(server, "get_neighbouring_node_ids", {
    graph: TEST_GRAPH,
    id: "arn:a",
    depth: 2,
  });

  t.same(result, { ids: ["arn:a", "arn:b", "arn:c"] }, "stops at depth 2");
});

test("get_neighbouring_node_ids — lists each node once in a densely connected graph", async (t) => {
  // Every node linked to every other: expanding nodes again on each visit
  // would take 59^5 (about 700 million) steps at depth 5.
  const ids = Array.from({ length: 60 }, (_, i) => `arn:${i}`);
  const edges = ids.flatMap((source, i) =>
    ids
      .slice(i + 1)
      .map((target) => edge(`${source}-${target}`, source, target)),
  );
  const state = makeState(
    ids.map((id) => makeNode(id, id)),
    edges,
  );
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerGraphFilters(server, resolveTo(state));

  const result = (await callTool(server, "get_neighbouring_node_ids", {
    graph: TEST_GRAPH,
    id: "arn:0",
    depth: 5,
  })) as { ids: string[] };

  t.same([...result.ids].sort(), [...ids].sort(), "every node, once");
});

test("get_neighbouring_node_ids — unknown id returns not-found message", async (t) => {
  const server = makeServer([makeNode("arn:x", "x")]);

  const result = await callTool(server, "get_neighbouring_node_ids", {
    graph: TEST_GRAPH,
    id: "arn:does-not-exist",
    depth: 1,
  });

  t.match(result as string, /No nodes found/, "reports not found");
});

test("get_neighbouring_node_ids — rejects a fractional depth or empty id as invalid arguments", async (t) => {
  const server = makeServer([makeNode("arn:a", "a")]);

  for (const input of [
    { id: "arn:a", depth: 1.5 },
    { id: "", depth: 1 },
  ]) {
    const result = await callToolResult(server, "get_neighbouring_node_ids", {
      graph: TEST_GRAPH,
      ...input,
    });
    t.equal(result.isError, true, `${JSON.stringify(input)} is an error`);
    t.match(
      result.content,
      [{ type: "text", text: /Input validation error/ }],
      "reported as invalid arguments, not a failure inside the tool",
    );
  }
});

// ---------------------------------------------------------------------------
// summarise_infrastructure
// ---------------------------------------------------------------------------

/** A node of a category, optionally inside a parent. */
function categorised(id: string, category: string, parent?: string): Node {
  return makeNode(id, id, {
    $graph: {
      id,
      label: id,
      nodeType: category,
      nodeClass: "visual",
      parent,
    },
    resource: { id, name: id, category },
  });
}

test("summarise_infrastructure — counts each category, largest first", async (t) => {
  const state = makeState([
    categorised("arn:a", "compute"),
    categorised("arn:b", "storage"),
    categorised("arn:c", "compute"),
  ]);
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerGraphFilters(server, resolveTo(state));

  const result = await callTool(server, "summarise_infrastructure", {
    graph: TEST_GRAPH,
  });

  t.same(result, {
    nodes: 3,
    isolated: 3,
    categories: [
      { category: "compute", count: 2, isolated: 2 },
      { category: "storage", count: 1, isolated: 1 },
    ],
  });
});

test("summarise_infrastructure — counts as isolated what hide-isolated would remove", async (t) => {
  // An account holding: a VPC whose subnet holds only an orphan function; an
  // empty VPC; a function linked to a table; a function linked only to a
  // security group (an informational node); and an orphan bucket.
  const sg = categorised("sg", "ec2", "account");
  const state = makeState(
    [
      categorised("account", "account"),
      categorised("vpc", "ec2", "account"),
      categorised("subnet", "ec2", "vpc"),
      categorised("orphan-fn", "lambda", "subnet"),
      categorised("empty-vpc", "ec2", "account"),
      categorised("fn", "lambda", "account"),
      categorised("table", "dynamodb", "account"),
      categorised("cron", "lambda", "account"),
      { ...sg, $graph: { ...sg.$graph, nodeClass: "informational" } },
      categorised("bucket", "s3", "account"),
    ],
    [edge("fn-table", "fn", "table"), edge("cron-sg", "cron", "sg")],
  );
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerGraphFilters(server, resolveTo(state));

  const result = await callTool(server, "summarise_infrastructure", {
    graph: TEST_GRAPH,
  });

  t.same(result, {
    nodes: 10,
    isolated: 5,
    categories: [
      // vpc, subnet and empty-vpc are isolated; sg has an edge.
      { category: "ec2", count: 4, isolated: 3 },
      // orphan-fn only.
      { category: "lambda", count: 3, isolated: 1 },
      // The account holds connected nodes.
      { category: "account", count: 1, isolated: 0 },
      { category: "dynamodb", count: 1, isolated: 0 },
      { category: "s3", count: 1, isolated: 1 },
    ],
  });
});

test("summarise_infrastructure — reports empty on empty graph", async (t) => {
  const server = makeServer([]);

  const result = await callTool(server, "summarise_infrastructure", {
    graph: TEST_GRAPH,
  });

  t.match(result as string, /No categories found/, "reports empty");
});
