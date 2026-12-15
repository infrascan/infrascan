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

test("withViews reads a snapshot once for itself and every view built over it", async (t) => {
  const snapshots = store();
  let current = quiet(1);
  const viewed = withViews(snapshots, { read: async () => [current] });

  const snapshot = await viewed.get("prod-20261205000000");
  const first = await viewed.get("prod-20261205000000~quiet@v1");
  current = quiet(2, "fn-[01]");
  const second = await viewed.get("prod-20261205000000~quiet@v2");

  t.same(nodeIds(first), ["account", "account-functions"]);
  t.same(nodeIds(second), ["account", "account-functions", "fn-2"]);
  t.equal(snapshots.gets.get("prod-20261205000000"), 1);
  t.equal(
    second?.nodes.find((n) => n.$graph.id === "fn-2"),
    snapshot?.nodes.find((n) => n.$graph.id === "fn-2"),
    "a view shares the nodes it leaves alone with its snapshot",
  );
});

test("withViews reads only the views of the environment a view is of", async (t) => {
  const read: string[] = [];
  const viewed = withViews(store(), {
    read: async (environment) => {
      read.push(environment);
      if (environment !== "prod") throw new Error("staging's views are broken");
      return [quiet()];
    },
  });

  t.same(nodeIds(await viewed.get("prod-20261205000000~quiet@v1")), [
    "account",
    "account-functions",
  ]);
  t.same(read, ["prod"]);
});

test("the resolver keeps the states of the graphs last read", async (t) => {
  const snapshots = store();
  const resolve = createStateResolver(snapshots, { maxStates: 2 });
  const read = (id: string) => resolve({ type: "snapshot", id });

  const prod = await read("prod-20261205000000");
  await read("staging-20261205000000");
  t.equal(await read("prod-20261205000000"), prod, "built once");
  // A third graph drops staging, the one read longest ago.
  await read("prod-20261201000000");
  t.equal(await read("prod-20261205000000"), prod);
  await read("staging-20261205000000");
  t.same(Object.fromEntries(snapshots.gets), {
    "prod-20261205000000": 1,
    "staging-20261205000000": 2,
    "prod-20261201000000": 1,
  });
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

test("a view read by name follows its latest version", async (t) => {
  // The view is overwritten between calls, as overwrite_view would.
  let saved = quiet(1, "fn-0");
  const resolve = createStateResolver(
    withViews(store(), {
      read: async (environment) => (environment === "prod" ? [saved] : []),
    }),
  );
  const byName = { type: "view", environment: "prod", name: "quiet" } as const;
  t.same(nodeIds((await resolve(byName)).graph), [
    "account",
    "fn-0",
    "fn-1",
    "fn-2",
  ]);

  saved = quiet(2, "fn-*");
  t.same(nodeIds((await resolve(byName)).graph), [
    "account",
    "account-functions",
  ]);

  // A pinned build is cached by its id, which always names that build, but
  // once it is no longer listed a resolver that has not built it refuses it.
  const fresh = createStateResolver(
    withViews(store(), { read: async () => [saved] }),
  );
  await t.rejects(
    fresh({ type: "pinned_view", id: "prod-20261205000000~quiet@v1" }),
    { message: /No view with id .*@v1: the view has changed.*"type": "view"/ },
  );
  t.same(
    nodeIds(
      (await fresh({ type: "pinned_view", id: "prod-20261205000000~quiet@v2" }))
        .graph,
    ),
    ["account", "account-functions"],
  );
});

test("the resolver names what it could not find", async (t) => {
  const resolve = createStateResolver(withViews(store(), prodViews));
  await t.rejects(
    resolve({ type: "view", environment: "prod", name: "loud" }),
    {
      message: /prod has no view named loud. Its views are: quiet/,
    },
  );
  await t.rejects(
    resolve({ type: "view", environment: "staging", name: "quiet" }),
    { message: /staging has no view named quiet. Its views are: none/ },
  );
  await t.rejects(resolve({ type: "snapshot", id: "prod-20990101000000" }), {
    message: /No snapshot with id prod-20990101000000/,
  });
});

test("the resolver names the environments when a view's is not one", async (t) => {
  const resolve = createStateResolver(withViews(store(), prodViews));
  await t.rejects(
    resolve({ type: "view", environment: "stage", name: "quiet" }),
    {
      message:
        "No environment named stage. The environments are: prod, staging.",
    },
  );
  await t.rejects(
    createStateResolver(makeStore([]))({
      type: "view",
      environment: "prod",
      name: "quiet",
    }),
    { message: "There are no graphs yet: scan first." },
  );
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

test("withViews fails a view whose removed node a newer scan no longer has", async (t) => {
  const trimmed: View = {
    ...quiet(),
    translations: [{ type: "remove", nodes: ["fn-1"] }],
    lastRendered: { version: 1, snapshot: "prod-20261201000000" },
  };
  const viewed = withViews(
    makeStore([
      { ref: { id: "prod-20261201000000" }, graph: graph(["fn-0", "fn-1"]) },
      { ref: { id: "prod-20261205000000" }, graph: graph(["fn-0"]) },
    ]),
    { read: async () => [trimmed] },
  );

  await t.rejects(viewed.get("prod-20261205000000~quiet@v1"), {
    message:
      /^View quiet v1 could not be built over prod-20261205000000: remove \(translations\[0\]\) lists an id the graph does not hold\. fn-1 is not in the graph.* It was last built over prod-20261201000000, at v1\. Fix it with preview_view and overwrite_view\.$/,
  });
});
