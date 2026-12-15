import { test } from "tap";
import type {
  InformationalGraph,
  Node,
} from "@infrascan/informational-serializer";
import { createStateResolver } from "./store";
import { makeStore } from "./tools/test-helpers";
import { ViewSchema, withViews, type View } from "./views";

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

/** The view quiet at a version, collapsing the functions its glob matches. */
function quiet(version = 1, glob = "fn-*"): View {
  return {
    name: "quiet",
    description: "prod with its functions collapsed",
    version,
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

const prodViews = {
  read: async (environment: string) =>
    environment === "prod" ? [quiet()] : [],
};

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
    id: "prod-20261205000000~quiet@v1",
    environment: "prod",
    view: {
      name: "quiet",
      version: 1,
      description: "prod with its functions collapsed",
      snapshot: "prod-20261205000000",
    },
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

test("withViews names a view's version in its id", async (t) => {
  const viewed = withViews(store(), {
    read: async () => [quiet(2, "nothing-*")],
  });
  const [view] = (await viewed.list()).filter((ref) => ref.view != null);

  t.equal(view.id, "prod-20261205000000~quiet@v2");
  t.same(
    nodeIds(await viewed.get(view.id)),
    ["account", "fn-0", "fn-1", "fn-2"],
    "its translations are applied",
  );
  t.equal(
    await viewed.get("prod-20261205000000~quiet@v1"),
    undefined,
    "another version's id is not served",
  );
});

test("withViews returns undefined for a view id it does not list", async (t) => {
  const viewed = withViews(store(), prodViews);
  t.equal(await viewed.get("prod-20261205000000~quiet@v9"), undefined);
  t.equal(await viewed.get("prod-20261201000000~quiet@v1"), undefined);
});

test("withViews passes on an error loading views, so the model sees it", async (t) => {
  const viewed = withViews(store(), {
    read: async () => {
      throw new Error("views.json is invalid");
    },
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

test("ViewSchema refuses a view without a description or a version", async (t) => {
  t.ok(ViewSchema.safeParse(quiet()).success);
  t.notOk(ViewSchema.safeParse({ ...quiet(), version: 0 }).success);
  const { description, ...undescribed } = quiet();
  t.notOk(ViewSchema.safeParse(undescribed).success);
});

test("withViews says when a view that fails was last built", async (t) => {
  const broken: View = {
    ...quiet(),
    translations: [
      { type: "isolate" } as unknown as View["translations"][number],
    ],
    lastRendered: { version: 1, snapshot: "prod-20261201000000" },
  };
  const viewed = withViews(store(), { read: async () => [broken] });

  await t.rejects(viewed.get("prod-20261205000000~quiet@v1"), {
    message:
      'View quiet v1 could not be built over prod-20261205000000: Unknown graph translation "isolate". It was last built over prod-20261201000000, at v1. Fix it with preview_view and overwrite_view.',
  });
});
