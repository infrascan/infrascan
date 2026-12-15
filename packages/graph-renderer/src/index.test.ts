import t from "tap";
import { buildModel, fromElements, hiddenFrom } from "./model";
import { graphBounds, layoutGraph } from "./layout";
import { StyleResolver, parseColor } from "./style";
import type { GraphData, GraphElement } from "./types";

function overlaps(
  model: ReturnType<typeof buildModel>,
  a: number,
  b: number,
): boolean {
  return (
    Math.abs(model.x[a] - model.x[b]) < (model.w[a] + model.w[b]) / 2 &&
    Math.abs(model.y[a] - model.y[b]) < (model.h[a] + model.h[b]) / 2
  );
}

function contains(
  model: ReturnType<typeof buildModel>,
  outer: number,
  inner: number,
): boolean {
  return (
    model.x[inner] - model.w[inner] / 2 >=
      model.x[outer] - model.w[outer] / 2 &&
    model.x[inner] + model.w[inner] / 2 <=
      model.x[outer] + model.w[outer] / 2 &&
    model.y[inner] - model.h[inner] / 2 >=
      model.y[outer] - model.h[outer] / 2 &&
    model.y[inner] + model.h[inner] / 2 <= model.y[outer] + model.h[outer] / 2
  );
}

/** A graph with boxes three deep, connected and unconnected nodes, a cycle and a hub. */
function sample(): GraphData {
  const nodes = [
    { id: "account" },
    { id: "region", parent: "account" },
    { id: "vpc", parent: "region" },
    { id: "empty-box-sibling", parent: "account" },
  ];
  const edges = [];
  for (let i = 0; i < 30; i += 1) {
    nodes.push({ id: `fn-${i}`, parent: i % 3 === 0 ? "vpc" : "region" });
    if (i > 0 && i < 20) {
      edges.push({ source: `fn-${i}`, target: "fn-0" });
    }
  }
  edges.push({ source: "fn-0", target: "fn-1" });
  edges.push({ source: "fn-21", target: "fn-22" });
  edges.push({ source: "fn-22", target: "fn-21" });
  return { nodes, edges };
}

t.test("fromElements reads the serializer's elements", (t) => {
  const elements: GraphElement[] = [
    {
      group: "nodes",
      data: { id: "a", name: "Alpha", type: "lambda-function", parent: "p" },
    },
    {
      group: "nodes",
      data: { id: "p", $graph: { label: "Parent", nodeType: "AWS-Account" } },
    },
    {
      group: "edges",
      data: { id: "e", name: "reads", source: "a", target: "p" },
    },
  ];
  const data = fromElements(elements);
  t.match(data.nodes[0], {
    id: "a",
    label: "Alpha",
    type: "lambda-function",
    parent: "p",
  });
  t.match(data.nodes[1], { id: "p", label: "Parent", type: "AWS-Account" });
  t.match(data.edges[0], { id: "e", label: "reads", source: "a", target: "p" });
  t.end();
});

t.test("buildModel drops what cannot be drawn", (t) => {
  const model = buildModel({
    nodes: [
      { id: "a", parent: "missing" },
      { id: "a" },
      { id: "b", parent: "c" },
      { id: "c", parent: "b" },
      { id: "d", parent: "d" },
      { id: "e", parent: "a" },
    ],
    edges: [
      { source: "a", target: "nowhere" },
      { source: "a", target: "a" },
      { source: "a", target: "e" },
    ],
  });
  t.equal(model.nodes.length, 5, "the repeated id is dropped");
  t.equal(
    model.parent[model.index.get("a") as number],
    -1,
    "a missing parent is ignored",
  );
  t.equal(
    model.parent[model.index.get("d") as number],
    -1,
    "a node is not its own parent",
  );
  const b = model.index.get("b") as number;
  const c = model.index.get("c") as number;
  t.ok(
    (model.parent[b] === -1) !== (model.parent[c] === -1),
    "a loop of parents is cut in one place",
  );
  t.equal(model.edges.length, 2, "only the edges between known nodes are kept");
  t.equal(
    model.edgeSource[0],
    model.edgeTarget[0],
    "an edge from a node to itself is kept",
  );
  t.equal(model.depth[model.index.get("e") as number], 1);
  t.same(
    Array.from(
      model.incident.slice(model.incidentStart[0], model.incidentStart[1]),
    ),
    [0, 1],
    "an edge from a node to itself touches it once",
  );
  t.end();
});

t.test("layoutGraph is not moved by an edge from a node to itself", (t) => {
  const nodes = ["a", "b", "c"].map((id) => ({ id }));
  const edges = [{ source: "a", target: "b" }];
  const plain = buildModel({ nodes, edges });
  layoutGraph(plain);
  const looped = buildModel({
    nodes,
    edges: [
      ...edges,
      { source: "c", target: "c" },
      { source: "a", target: "a" },
    ],
  });
  layoutGraph(looped);
  t.same(Array.from(looped.x), Array.from(plain.x));
  t.same(Array.from(looped.y), Array.from(plain.y));
  t.end();
});

t.test("layoutGraph keeps nodes apart and inside their boxes", (t) => {
  const model = buildModel(sample());
  layoutGraph(model);
  const count = model.nodes.length;
  for (let i = 0; i < count; i += 1) {
    t.ok(
      Number.isFinite(model.x[i]) && Number.isFinite(model.y[i]),
      `${model.nodes[i].id} is placed`,
    );
    t.ok(model.w[i] > 0 && model.h[i] > 0, `${model.nodes[i].id} has a size`);
    if (model.parent[i] !== -1) {
      t.ok(
        contains(model, model.parent[i], i),
        `${model.nodes[i].id} is inside its parent`,
      );
    }
    for (let j = i + 1; j < count; j += 1) {
      if (model.parent[i] === model.parent[j]) {
        t.notOk(
          overlaps(model, i, j),
          `${model.nodes[i].id} and ${model.nodes[j].id} do not overlap`,
        );
      }
    }
  }
  const bounds = graphBounds(model);
  t.ok(bounds.width > 0 && bounds.height > 0);
  t.end();
});

t.test(
  "layoutGraph gives the same result every time, and handles an empty graph",
  (t) => {
    const first = buildModel(sample());
    const second = buildModel(sample());
    layoutGraph(first);
    layoutGraph(second);
    t.same(Array.from(first.x), Array.from(second.x));
    t.same(Array.from(first.y), Array.from(second.y));

    const empty = buildModel({ nodes: [], edges: [] });
    layoutGraph(empty);
    t.same(graphBounds(empty), { x: 0, y: 0, width: 0, height: 0 });
    t.end();
  },
);

t.test("layoutGraph places a node after the node that points at it", (t) => {
  const model = buildModel({
    nodes: [{ id: "a" }, { id: "b" }, { id: "c" }],
    edges: [
      { source: "a", target: "b" },
      { source: "b", target: "c" },
    ],
  });
  layoutGraph(model);
  const along = (id: string) => {
    const i = model.index.get(id) as number;
    return model.x[i] + model.y[i];
  };
  t.ok(
    along("a") < along("b") && along("b") < along("c"),
    "the chain reads in order",
  );
  t.end();
});

t.test("layoutGraph copes with a large graph quickly", (t) => {
  const nodes = [];
  const edges = [];
  for (let g = 0; g < 200; g += 1) {
    nodes.push({ id: `g${g}` });
    for (let i = 0; i < 100; i += 1) {
      nodes.push({ id: `g${g}-${i}`, parent: `g${g}` });
      edges.push({
        source: `g${g}-${i}`,
        target: `g${(g + 7) % 200}-${(i * 13) % 100}`,
      });
      edges.push({ source: `g${g}-${i}`, target: `g${g}-${(i + 1) % 100}` });
    }
  }
  const started = Date.now();
  const model = buildModel({ nodes, edges });
  layoutGraph(model);
  t.equal(model.nodes.length, 20200);
  t.equal(model.edges.length, 40000);
  t.ok(
    Date.now() - started < 5000,
    "20,000 nodes and 40,000 edges lay out in well under five seconds",
  );
  t.end();
});

t.test("StyleResolver applies rules in order, by type, data and kind", (t) => {
  const resolver = new StyleResolver([
    { style: { color: "#111111", size: 40 } },
    { type: ["cache", "db"], style: { icon: "db", color: "#222222" } },
    {
      type: "cache",
      where: { "engine.type": "redis" },
      style: { icon: "redis" },
    },
    {
      type: "cache",
      where: { name: "default" },
      style: { icon: "default-cache" },
    },
    { group: true, style: { color: "#333333" } },
  ]);
  t.same(resolver.resolve({ id: "x", type: "queue" }, false), {
    color: "#111111",
    size: 40,
  });
  t.same(resolver.resolve({ id: "x", type: "db" }, false), {
    color: "#222222",
    size: 40,
    icon: "db",
  });
  t.equal(
    resolver.resolve(
      { id: "x", type: "cache", data: { engine: { type: "redis" } } },
      false,
    ).icon,
    "redis",
  );
  t.equal(
    resolver.resolve({ id: "x", type: "cache", label: "default" }, false).icon,
    "default-cache",
  );
  t.equal(resolver.resolve({ id: "x", type: "db" }, true).color, "#333333");
  t.equal(
    resolver.resolve({ id: "x", type: "db", icon: "mine" }, false).icon,
    "mine",
    "a node's own icon wins",
  );
  t.end();
});

t.test("parseColor reads the supported forms", (t) => {
  t.same(parseColor("#fff"), [255, 255, 255, 255]);
  t.same(parseColor("#0a141e80"), [10, 20, 30, 128]);
  t.same(parseColor("rgb(1, 2, 3)"), [1, 2, 3, 255]);
  t.same(parseColor("rgba(1, 2, 3, 0.5)"), [1, 2, 3, 128]);
  t.same(parseColor("rgb(100% 0% 0% / 50%)"), [255, 0, 0, 128]);
  t.same(parseColor("transparent"), [0, 0, 0, 0]);
  t.same(parseColor("not a colour"), [128, 128, 128, 255]);
  t.end();
});

t.test("hiding a box hides what is inside it", (t) => {
  const model = buildModel({
    nodes: [
      { id: "outer" },
      { id: "inner", parent: "outer", hidden: true },
      { id: "leaf", parent: "inner" },
      { id: "sibling", parent: "outer" },
      { id: "free" },
    ],
    edges: [],
  });
  const hidden = (id: string) => model.hidden[model.index.get(id) as number];
  t.equal(hidden("outer"), 0);
  t.equal(hidden("inner"), 1);
  t.equal(hidden("leaf"), 1, "a node in a hidden box is hidden");
  t.equal(hidden("sibling"), 0);
  t.equal(hidden("free"), 0);

  const own = new Uint8Array(model.nodes.length);
  own[model.index.get("leaf") as number] = 1;
  t.same(
    Array.from(hiddenFrom(model, own)),
    [0, 0, 1, 0, 0],
    "showing the box leaves a node hidden by name hidden",
  );
  t.end();
});

t.test("layoutGraph leaves hidden nodes out", (t) => {
  const data: GraphData = {
    nodes: [{ id: "box" }, { id: "other" }],
    edges: [],
  };
  for (let i = 0; i < 30; i += 1) {
    data.nodes.push({ id: `n${i}`, parent: "box" });
    data.edges.push({ source: `n${i}`, target: "other" });
  }
  const full = buildModel(data);
  layoutGraph(full);
  const whole = graphBounds(full);

  const partial = buildModel({
    ...data,
    nodes: data.nodes.map((node, at) =>
      at >= 4 ? { ...node, hidden: true } : node,
    ),
  });
  layoutGraph(partial);
  const rest = graphBounds(partial);
  t.ok(
    rest.width * rest.height < whole.width * whole.height * 0.5,
    "the graph closes up around what is left",
  );
  const box = partial.index.get("box") as number;
  for (let i = 0; i < partial.nodes.length; i += 1) {
    if (partial.hidden[i] === 0 && partial.parent[i] === box) {
      t.ok(contains(partial, box, i), `${partial.nodes[i].id} is in its box`);
    }
    t.ok(Number.isFinite(partial.x[i]) && Number.isFinite(partial.y[i]));
  }

  const none = buildModel({
    nodes: data.nodes.map((node) => ({ ...node, hidden: true })),
    edges: data.edges,
  });
  layoutGraph(none);
  t.same(graphBounds(none), { x: 0, y: 0, width: 0, height: 0 });

  const emptied = buildModel({
    ...data,
    nodes: data.nodes.map((node) =>
      node.parent === "box" ? { ...node, hidden: true } : node,
    ),
  });
  layoutGraph(emptied);
  const emptyBox = emptied.index.get("box") as number;
  t.ok(
    emptied.w[emptyBox] > 0 && emptied.h[emptyBox] > 0,
    "a box with everything in it hidden is still drawn",
  );
  t.end();
});
