import { test } from "tap";
import * as z from "zod";
import type {
  InformationalGraph,
  Node,
} from "@infrascan/informational-serializer";
import {
  applyTranslations,
  GraphTranslationSchema,
  type GraphTranslation,
} from "./translations";
import { buildScanState } from "./tools/state";

function node(id: string, category: string, parent?: string): Node {
  return {
    $graph: { id, label: id, nodeType: category, nodeClass: "visual", parent },
    resource: { id, name: id, category },
    tenant: { provider: "aws", tenantId: "123456789012" },
  } as Node;
}

/** An account holding functions fn-0 and fn-1, buckets bucket-0 and bucket-1, and a table. */
function graph(): InformationalGraph {
  return {
    nodes: [
      node("account", "account"),
      node("fn-0", "lambda", "account"),
      node("fn-1", "lambda", "account"),
      node("bucket-0", "s3", "account"),
      node("bucket-1", "s3", "account"),
      node("table", "dynamodb", "account"),
    ],
    edges: [
      {
        id: "fn-0-table",
        source: "fn-0",
        target: "table",
        metadata: { roleArn: "role-0" },
      },
      { id: "fn-1-bucket-0", source: "fn-1", target: "bucket-0", metadata: {} },
    ],
  };
}

const reduceFunctions: GraphTranslation = {
  type: "reduce",
  rule: { id: "functions", service: "lambda", glob: "fn-*" },
};
const reduceBuckets: GraphTranslation = {
  type: "reduce",
  rule: { id: "buckets", service: "s3", regex: "^bucket-" },
};

const nodeIds = (translated: InformationalGraph) =>
  translated.nodes.map((n) => n.$graph.id).sort();
const edges = (translated: InformationalGraph) =>
  translated.edges.map(({ source, target, metadata }) => ({
    source,
    target,
    metadata,
  }));

test("applyTranslations returns the graph unchanged when there are none", async (t) => {
  const original = graph();
  t.equal(await applyTranslations(original, []), original);
});

test("applyTranslations collapses the nodes a rule matches, keeping their edges", async (t) => {
  const original = graph();
  const before = structuredClone(original);

  const translated = await applyTranslations(original, [reduceFunctions]);

  t.same(nodeIds(translated), [
    "account",
    "account-functions",
    "bucket-0",
    "bucket-1",
    "table",
  ]);
  t.same(edges(translated), [
    {
      source: "account-functions",
      target: "table",
      metadata: { roleArn: "role-0" },
    },
    { source: "account-functions", target: "bucket-0", metadata: {} },
  ]);
  t.same(original, before, "the given graph is left as it is");
});

test("applyTranslations applies translations in order, each on the last one's result", async (t) => {
  const translated = await applyTranslations(graph(), [
    reduceFunctions,
    reduceBuckets,
  ]);

  t.same(nodeIds(translated), [
    "account",
    "account-buckets",
    "account-functions",
    "table",
  ]);
  t.same(edges(translated), [
    {
      source: "account-functions",
      target: "table",
      metadata: { roleArn: "role-0" },
    },
    { source: "account-functions", target: "account-buckets", metadata: {} },
  ]);
  t.ok(buildScanState(translated), "the query tools can load the result");
});

test("applyTranslations rejects a translation of an unknown type", async (t) => {
  await t.rejects(
    applyTranslations(graph(), [
      { type: "explode" } as unknown as GraphTranslation,
    ]),
    { message: 'Unknown graph translation "explode"' },
  );
});

const hideIsolated: GraphTranslation = { type: "hide-isolated" };

function informationalNode(id: string, parent?: string): Node {
  const built = node(id, "ec2", parent);
  return { ...built, $graph: { ...built.$graph, nodeClass: "informational" } };
}

test("hide-isolated removes nodes with no edges and no children", async (t) => {
  const original = graph();
  const before = structuredClone(original);

  const translated = await applyTranslations(original, [hideIsolated]);

  t.same(nodeIds(translated), ["account", "bucket-0", "fn-0", "fn-1", "table"]);
  t.equal(translated.edges.length, 2, "every edge is kept");
  t.same(original, before, "the given graph is left as it is");
  t.ok(buildScanState(translated), "the query tools can load the result");
});

test("hide-isolated removes every ancestor it leaves empty, however deep", async (t) => {
  const translated = await applyTranslations(
    {
      nodes: [
        node("account", "account"),
        node("region", "region", "account"),
        node("vpc", "vpc", "region"),
        node("subnet", "subnet", "vpc"),
        node("orphan", "lambda", "subnet"),
        node("empty-vpc", "vpc", "region"),
        node("busy-vpc", "vpc", "region"),
        node("fn", "lambda", "busy-vpc"),
        node("table", "dynamodb", "region"),
      ],
      edges: [{ id: "fn-table", source: "fn", target: "table", metadata: {} }],
    },
    [hideIsolated],
  );

  t.same(nodeIds(translated), ["account", "busy-vpc", "fn", "region", "table"]);
});

test("hide-isolated removes the whole graph when nothing is connected", async (t) => {
  const translated = await applyTranslations(
    {
      nodes: [node("account", "account"), node("fn", "lambda", "account")],
      edges: [],
    },
    [hideIsolated],
  );
  t.same(translated.nodes, []);
});

test("hide-isolated counts an edge to an informational node as a connection", async (t) => {
  const translated = await applyTranslations(
    {
      nodes: [
        node("account", "account"),
        informationalNode("sg", "account"),
        node("fn", "lambda", "account"),
      ],
      edges: [{ id: "fn-sg", source: "fn", target: "sg", metadata: {} }],
    },
    [hideIsolated],
  );
  t.same(nodeIds(translated), ["account", "fn", "sg"]);
});

test("hide-isolated sees the graph the translations before it left", async (t) => {
  // bucket-1 has no edges of its own, but once collapsed with bucket-0 its
  // node carries bucket-0's edge.
  t.same(
    nodeIds(await applyTranslations(graph(), [reduceBuckets, hideIsolated])),
    ["account", "account-buckets", "fn-0", "fn-1", "table"],
  );
  t.same(
    nodeIds(await applyTranslations(graph(), [hideIsolated, reduceBuckets])),
    ["account", "bucket-0", "fn-0", "fn-1", "table"],
    "hidden first, bucket-1 is gone and bucket-0 has nothing to collapse with",
  );
});

test("GraphTranslationSchema accepts a reduce rule with a glob or a regex", async (t) => {
  for (const rule of [
    { id: "previews", service: "lambda", glob: "arn:*:function:pr-*" },
    { id: "tasks", service: "ecs", regex: "^arn:aws:ecs:.*:task/" },
  ]) {
    t.ok(GraphTranslationSchema.safeParse({ type: "reduce", rule }).success);
  }
});

test("GraphTranslationSchema refuses what applyTranslations cannot apply", async (t) => {
  const problems = (value: unknown) => {
    const result = GraphTranslationSchema.safeParse(value);
    return result.success
      ? ""
      : result.error.issues.map((i) => i.message).join("; ");
  };
  const reduce = (rule: Record<string, unknown>) => ({ type: "reduce", rule });

  t.match(problems({ type: "explode" }), /reduce/);
  t.match(problems({ type: "hide-isolated", value: false }), /value/);
  t.match(
    problems(reduce({ id: "r", service: "s" })),
    /either "glob" or "regex"/,
  );
  t.match(
    problems(reduce({ id: "r", service: "s", glob: "a", regex: "b" })),
    /either "glob" or "regex"/,
  );
  t.match(
    problems(reduce({ id: "r", service: "s", regex: "(" })),
    /Invalid regex/,
  );
  t.match(
    problems(reduce({ id: "R s", service: "s", glob: "a" })),
    /lowercase letters/,
  );
  t.match(
    problems(reduce({ id: "r", service: "s", glob: "a", flags: "i" })),
    /flags/,
  );
});

test("GraphTranslationSchema publishes that a rule needs glob or regex", async (t) => {
  const schema = z.toJSONSchema(GraphTranslationSchema, {
    io: "input",
  }) as unknown as {
    oneOf: { properties: { rule: Record<string, unknown> } }[];
  };
  const { rule } = schema.oneOf[0].properties;
  t.same(rule.oneOf, [{ required: ["glob"] }, { required: ["regex"] }]);
  t.match(rule.description, /exactly one of glob or regex/);
  t.equal(
    rule.additionalProperties,
    false,
    "so a rule with both matches both branches, and fails oneOf",
  );
});
