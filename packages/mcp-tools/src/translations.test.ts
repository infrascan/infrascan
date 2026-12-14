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
      { type: "isolate" } as unknown as GraphTranslation,
    ]),
    { message: 'Unknown graph translation "isolate"' },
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

  t.match(problems({ type: "isolate" }), /reduce/);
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
