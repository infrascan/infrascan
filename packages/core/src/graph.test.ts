import type { BaseState } from "@infrascan/shared-types";
import t from "tap";
import { Graph } from "./graph";

function testNode(id: string, parent?: string) {
  return {
    $graph: { id, label: id, parent },
    resource: { id, category: "test" },
  } as unknown as BaseState<unknown>;
}

t.test("removeNode removes the node from its parent's children", (tap) => {
  const graph = Graph();
  graph.addNode(testNode("parent"));
  graph.addNode(testNode("child-0", "parent"));
  graph.addNode(testNode("child-1", "parent"));

  graph.removeNode("child-0");

  tap.same(Object.keys(graph.getNode("parent")?.children ?? {}), ["child-1"]);
  tap.end();
});

t.test("removeNode removes a node without a parent", (tap) => {
  const graph = Graph();
  graph.addNode(testNode("root"));

  graph.removeNode("root");

  tap.equal(graph.getNode("root"), undefined);
  tap.end();
});

t.test("addNode clones the node it is given", (tap) => {
  const graph = Graph();
  const node = testNode("node");
  graph.addNode(node);

  tap.not(graph.getNode("node")?.resource, node.resource);
  tap.same(graph.getNode("node")?.resource, node.resource);
  tap.end();
});

t.test("without cloneNodes, a node shares its components", (tap) => {
  const graph = Graph({ cloneNodes: false });
  const parent = testNode("parent");
  const child = testNode("child", "parent");
  graph.addNode(parent);
  graph.addNode(child);
  graph.addEdge({ source: "child", target: "parent", metadata: {} });

  tap.equal(graph.getNode("child")?.resource, child.resource);
  // The graph's references are kept on its own copy, not on the node given.
  tap.not(graph.getNode("child"), child);
  tap.same(Object.keys(child), ["$graph", "resource"]);
  tap.equal(graph.getNode("child")?.parent, graph.getNode("parent"));
  tap.same(Object.keys(graph.getNode("parent")?.incomingEdges ?? {}), [
    "child-parent",
  ]);
  tap.end();
});
