import t from "tap";
import { buildScanState } from "./state";
import { makeNode } from "./test-helpers";

const edge = (source: string, target: string) => ({
  id: `${source}-${target}`,
  source,
  target,
  metadata: {},
});

function typed(id: string, nodeType: string, parent?: string) {
  const node = makeNode(id, id);
  return { ...node, $graph: { ...node.$graph, nodeType, parent } };
}

t.test("buildScanState indexes the graph's own nodes", async (t) => {
  const nodes = [
    typed("account", "account"),
    typed("fn-0", "lambda", "account"),
    typed("table", "dynamodb", "account"),
    typed("fn-1", "lambda", "account"),
  ];
  const graph = { nodes, edges: [] };
  const state = buildScanState(graph);

  t.equal(state.graph, graph);
  t.equal(state.nodeMap["fn-0"], nodes[1], "the node itself, not a copy");
  t.same([...state.nodesByType.keys()], ["account", "lambda", "dynamodb"]);
  t.equal(state.nodesByType.get("lambda")?.[0], nodes[1]);
  t.equal(state.nodesByType.get("lambda")?.[1], nodes[3], "in graph order");
});

t.test(
  "buildScanState lists each node's neighbours, outgoing first",
  async (t) => {
    const state = buildScanState({
      nodes: ["a", "b", "c", "alone"].map((id) => makeNode(id, id)),
      edges: [edge("c", "b"), edge("b", "a"), edge("a", "b"), edge("b", "c")],
    });

    t.same(Object.fromEntries(state.neighbours), {
      a: ["b", "b"],
      b: ["a", "c", "c", "a"],
      c: ["b", "b"],
      alone: [],
    });
  },
);

t.test(
  "buildScanState refuses a graph that does not hold together",
  async (t) => {
    t.throws(
      () =>
        buildScanState({
          nodes: [makeNode("a", "a"), makeNode("a", "again")],
          edges: [],
        }),
      { message: "Node a already exists in graph." },
      "two nodes with one id",
    );
    t.throws(
      () =>
        buildScanState({
          nodes: [typed("child", "lambda", "account"), makeNode("account", "")],
          edges: [],
        }),
      { message: "Node account not found in graph." },
      "a node before its parent",
    );
    for (const dangling of [edge("a", "gone"), edge("gone", "a")]) {
      t.throws(
        () =>
          buildScanState({ nodes: [makeNode("a", "a")], edges: [dangling] }),
        { message: "Node gone not found in graph." },
      );
    }
  },
);
