import t from "tap";
import { StaticStateProvider } from "./static";
import { makeNode } from "../tools/test-helpers";

t.test("serves the graph it was built with, built once", async (t) => {
  const graph = { nodes: [makeNode("a", "orders-api")], edges: [] };
  const provider = new StaticStateProvider(graph);

  const state = provider.getState();
  t.equal(state.graph, graph);
  t.ok(state.nodeMap.a);
  t.ok(state.deserializedGraph.getNode("a"));
  t.equal(provider.getState(), state);
});
