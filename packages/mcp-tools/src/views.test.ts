import { test } from "tap";
import type {
  InformationalGraph,
  Node,
} from "@infrascan/informational-serializer";
import { createStateResolver } from "./store";
import { makeStore } from "./tools/test-helpers";
import { withViews, type View } from "./views";

function node(id: string, category: string, parent?: string): Node {
  return {
    $graph: { id, label: id, nodeType: category, nodeClass: "visual", parent },
    resource: { id, name: id, category },
    tenant: { provider: "aws", tenantId: "123456789012" },
  } as Node;
}

/** An account holding the given functions. */
function graph(functions: string[]): InformationalGraph {
  return {
    nodes: [
      node("account", "account"),
      ...functions.map((id) => node(id, "lambda", "account")),
    ],
    edges: [],
  };
}

const nodeIds = (g: InformationalGraph | undefined) =>
  g?.nodes.map((n) => n.$graph.id).sort();

function quiet(glob = "fn-*"): View {
  return {
    name: "quiet",
    translations: [
      { type: "reduce", rule: { id: "functions", service: "lambda", glob } },
    ],
  };
}

/** prod with an older and a newer snapshot, and staging with one. */
function store() {
  return makeStore([
    { ref: { id: "prod-20261201000000" }, graph: graph(["fn-0", "fn-1"]) },
    {
      ref: { id: "prod-20261205000000" },
      graph: graph(["fn-0", "fn-1", "fn-2"]),
    },
    { ref: { id: "staging-20261205000000" }, graph: graph(["fn-0"]) },
  ]);
}

const prodViews = async (environment: string) =>
  environment === "prod" ? [quiet()] : [];

test("withViews lists each view once, on its environment's latest snapshot", async (t) => {
  const refs = await withViews(store(), prodViews).list();
  const views = refs.filter((ref) => ref.view != null);

  t.same(
    refs.filter((ref) => ref.view == null).map((ref) => ref.id),
    ["prod-20261201000000", "prod-20261205000000", "staging-20261205000000"],
    "every snapshot is still listed",
  );
  t.equal(views.length, 1);
  t.match(views[0], {
    id: /^prod-20261205000000~quiet-[0-9a-f]{8}$/,
    environment: "prod",
    view: { name: "quiet", snapshot: "prod-20261205000000" },
  });
});

test("withViews builds a view by applying its translations to the snapshot", async (t) => {
  const viewed = withViews(store(), prodViews);
  const [view] = (await viewed.list()).filter((ref) => ref.view != null);

  t.same(nodeIds(await viewed.get(view.id)), ["account", "account-functions"]);
  t.same(
    nodeIds(await viewed.get("prod-20261205000000")),
    ["account", "fn-0", "fn-1", "fn-2"],
    "the snapshot is served unchanged",
  );
});

test("withViews gives a view a new id when its translations change", async (t) => {
  const idFor = async (view: View) =>
    (await withViews(store(), async () => [view]).list()).find(
      (ref) => ref.view != null,
    )?.id;

  t.not(await idFor(quiet("fn-*")), await idFor(quiet("fn-1*")));
  t.not(
    await idFor({
      name: "quiet",
      translations: [
        { type: "reduce", rule: { id: "f", service: "lambda", regex: /^fn-/ } },
      ],
    }),
    await idFor({
      name: "quiet",
      translations: [
        {
          type: "reduce",
          rule: { id: "f", service: "lambda", regex: /^fn-1/ },
        },
      ],
    }),
    "a changed regex changes the id too",
  );
});

test("withViews returns undefined for a view id it does not list", async (t) => {
  const viewed = withViews(store(), prodViews);
  t.equal(await viewed.get("prod-20261205000000~quiet-00000000"), undefined);
  t.equal(await viewed.get("prod-20261201000000~quiet-00000000"), undefined);
});

test("withViews passes on an error loading views, so the model sees it", async (t) => {
  const viewed = withViews(store(), async () => {
    throw new Error("views.json is invalid");
  });
  await t.rejects(viewed.list(), { message: "views.json is invalid" });
});

test("a view does not stop the resolver defaulting to the only snapshot", async (t) => {
  const single = makeStore([
    { ref: { id: "prod-20261205000000" }, graph: graph(["fn-0", "fn-1"]) },
  ]);
  const resolve = createStateResolver(withViews(single, prodViews));
  t.same(nodeIds((await resolve()).graph), ["account", "fn-0", "fn-1"]);
});
