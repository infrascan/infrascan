import t from "tap";
import type { CytoscapeGraph } from "@infrascan/cytoscape-serializer";
import { filterDanglingEdges } from "./render-graph";

function node(id: string): CytoscapeGraph {
  return { group: "nodes", data: { id } } as CytoscapeGraph;
}

function edge(id: string, source: string, target: string): CytoscapeGraph {
  return { group: "edges", data: { id, name: id, source, target } };
}

t.test("keeps edges between known nodes", async (t) => {
  const elements = [node("a"), node("b"), edge("a-b", "a", "b")];
  t.same(filterDanglingEdges(elements), { elements, removed: 0 });
});

t.test("drops edges with an unknown source or target", async (t) => {
  const elements = [
    node("a"),
    node("b"),
    edge("a-b", "a", "b"),
    edge("a-missing", "a", "missing"),
    edge("missing-b", "missing", "b"),
    edge("missing-missing", "x", "y"),
  ];
  t.same(filterDanglingEdges(elements), {
    elements: [node("a"), node("b"), edge("a-b", "a", "b")],
    removed: 3,
  });
});

t.test("counts nodes listed after the edges that use them", async (t) => {
  const elements = [edge("a-b", "a", "b"), node("a"), node("b")];
  t.same(filterDanglingEdges(elements), { elements, removed: 0 });
});
