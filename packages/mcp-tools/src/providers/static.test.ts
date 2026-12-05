import t from "tap";
import { StaticStateProvider } from "./static";
import { UnknownEnvironmentError } from "./errors";
import { makeNode } from "../tools/test-helpers";

const graph = () => ({ nodes: [makeNode("a", "orders-api")], edges: [] });

t.test("serves the graph it was built with, built once", async (t) => {
  const input = graph();
  const provider = new StaticStateProvider(input);

  const state = provider.getState();
  t.equal(state.graph, input);
  t.ok(state.nodeMap.a);
  t.ok(state.deserializedGraph.getNode("a"));
  t.equal(provider.getState(), state);
});

t.test("serves one default environment", async (t) => {
  const provider = new StaticStateProvider(graph());
  t.same(provider.listEnvironments(), [
    {
      id: "default",
      description: "The scanned infrastructure graph.",
      isDefault: true,
    },
  ]);
  t.equal(provider.getState("default"), provider.getState());
});

t.test("takes a named environment", async (t) => {
  const provider = new StaticStateProvider(graph(), { id: "production" });
  t.same(provider.listEnvironments(), [{ id: "production", isDefault: true }]);
  t.equal(provider.getState("production"), provider.getState());
});

t.test("throws for any other environment", async (t) => {
  const provider = new StaticStateProvider(graph());
  t.throws(() => provider.getState("staging"), UnknownEnvironmentError);
  t.throws(() => provider.getState("staging"), {
    message: /No environment "staging"\. Available environments: default\./,
  });
});
