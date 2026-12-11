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
