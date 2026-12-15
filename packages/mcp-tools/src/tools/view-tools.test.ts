import t from "tap";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type {
  InformationalGraph,
  Node,
} from "@infrascan/informational-serializer";
import { createStateResolver } from "../store";
import {
  serialisedUpdates,
  withViews,
  type View,
  type ViewStore,
} from "../views";
import { callTool, callToolResult, makeStore } from "./test-helpers";
import { registerPreviewView, registerSaveViews } from "./view-tools";

function node(id: string, category: string, parent?: string): Node {
  return {
    $graph: { id, label: id, nodeType: category, nodeClass: "visual", parent },
    resource: { id, name: id, category },
    tenant: { provider: "aws", tenantId: "123456789012" },
  } as Node;
}

/** An account holding the given functions. */
const graph = (...functions: string[]): InformationalGraph => ({
  nodes: [
    node("account", "account"),
    ...functions.map((id) => node(id, "lambda", "account")),
  ],
  edges: [],
});

const reduce = (id: string, glob: string) => ({
  type: "reduce" as const,
  rule: { id, service: "lambda", glob },
});

const quiet: View = {
  name: "quiet",
  description: "prod with its PR previews collapsed",
  version: 1,
  translations: [reduce("previews", "pr-*")],
};

/** A ViewStore in memory, with prod's views to start with. */
function memoryViews(...prod: View[]) {
  const stored = new Map<string, View[]>([["prod", prod]]);
  return {
    stored,
    read: async (environment: string) => stored.get(environment) ?? [],
    write: async (environment: string, views: View[]) => {
      stored.set(environment, views);
    },
  };
}

/** A server with the view tools over prod's two snapshots and staging's one. */
function server(views: ViewStore = memoryViews(quiet)) {
  const store = withViews(
    makeStore([
      { ref: { id: "prod-20261201000000" }, graph: graph("pr-1") },
      {
        ref: { id: "prod-20261205000000" },
        graph: graph("pr-1", "pr-2", "api"),
      },
      { ref: { id: "staging-20261205000000" }, graph: graph("api") },
    ]),
    views,
  );
  const mcp = new McpServer({ name: "test", version: "1.0.0" });
  const resolveState = createStateResolver(store);
  const update = serialisedUpdates(views);
  registerPreviewView(mcp, store, resolveState, views, update);
  registerSaveViews(mcp, store, resolveState, update);
  return mcp;
}

t.test("preview_view tries translations on the latest snapshot", async (t) => {
  t.same(
    await callTool(server(), "preview_view", {
      environment: "prod",
      translations: [reduce("previews", "pr-*"), reduce("nothing", "none-*")],
    }),
    {
      snapshot: "prod-20261205000000",
      translations: [reduce("previews", "pr-*"), reduce("nothing", "none-*")],
      nodes: { before: 4, after: 3 },
      edges: { before: 0, after: 0 },
      effects: [
        {
          type: "reduce",
          rule: "previews",
          collapsed: 2,
          into: ["account-previews"],
        },
        { type: "reduce", rule: "nothing", collapsed: 0, into: [] },
      ],
      warnings: [
        "Rule nothing collapsed nothing: its glob matches none of the 3 lambda node ids. Check what it matches with search_infrastructure, filtering by category lambda and by id with match glob.",
      ],
    },
  );
});

t.test("preview_view says why a rule collapsed nothing", async (t) => {
  const task = (id: string) =>
    node(`arn:aws:ecs:eu-west-1:1:task/prod/${id}`, "ecs", "account");
  const store = makeStore([
    {
      ref: { id: "prod-20261205000000" },
      graph: {
        nodes: [
          node("account", "account"),
          node("api", "lambda", "account"),
          task("a1"),
          task("b2"),
        ],
        edges: [],
      },
    },
  ]);
  const views = memoryViews();
  const mcp = new McpServer({ name: "test", version: "1.0.0" });
  registerPreviewView(
    mcp,
    store,
    createStateResolver(store),
    views,
    serialisedUpdates(views),
  );
  const warningOf = async (rule: Record<string, string>) => {
    const result = (await callTool(mcp, "preview_view", {
      environment: "prod",
      translations: [{ type: "reduce", rule: { id: "r", ...rule } }],
    })) as { warnings: string[] };
    return result.warnings[0];
  };

  t.equal(
    await warningOf({ service: "logs", glob: "*" }),
    "Rule r collapsed nothing: no node has category logs, so it matches nothing. Set service to one of the categories: account, ecs, lambda.",
    "a category no node has",
  );
  t.equal(
    await warningOf({ service: "ecs", glob: "arn:aws:ecs:*:*:task*" }),
    "Rule r collapsed nothing: its glob matches none of the 2 ecs node ids. Its * would match them across a /, but a glob * stops at each /: give each /-separated part its own pattern, or use regex. Check what it matches with search_infrastructure, filtering by category ecs and by id with match glob.",
    "a glob written for whole ARNs",
  );
  t.equal(
    await warningOf({ service: "ecs", regex: ":service/" }),
    "Rule r collapsed nothing: its regex matches none of the 2 ecs node ids. Check what it matches with search_infrastructure, filtering by category ecs and by id with match regex.",
    "a regex that matches no id",
  );
  t.equal(
    await warningOf({ service: "lambda", glob: "api" }),
    "Rule r collapsed nothing: it matches 1 lambda node, but no two share a parent, and a rule collapses only nodes under one parent.",
    "a match alone under its parent",
  );
  t.notOk(
    (
      (await callTool(mcp, "preview_view", {
        environment: "prod",
        translations: [
          {
            type: "reduce",
            rule: {
              id: "r",
              service: "ecs",
              glob: "arn:aws:ecs:*:*:task/prod/*",
            },
          },
        ],
      })) as Record<string, unknown>
    ).warnings,
    "a glob with a pattern per part collapses the tasks",
  );
});

t.test("preview_view reports each rule over the rules before it", async (t) => {
  // previews takes pr-1 and pr-2 before numbered can, and everything then
  // folds previews' node into its own.
  const result = (await callTool(server(), "preview_view", {
    environment: "prod",
    translations: [
      reduce("previews", "pr-*"),
      reduce("numbered", "pr-?"),
      reduce("everything", "*"),
    ],
  })) as Record<string, unknown>;
  t.same(result.nodes, { before: 4, after: 2 });
  t.same(result.effects, [
    {
      type: "reduce",
      rule: "previews",
      collapsed: 2,
      into: ["account-previews"],
    },
    { type: "reduce", rule: "numbered", collapsed: 0, into: [] },
    {
      type: "reduce",
      rule: "everything",
      collapsed: 2,
      into: ["account-everything"],
    },
  ]);
  t.same(result.warnings, [
    "Rule numbered collapsed nothing: the translations before it had already collapsed or removed the nodes it matches, leaving no two under one parent. Remove it, or move it before them.",
  ]);
});

t.test("preview_view reports what hide-isolated removed", async (t) => {
  const result = (await callTool(server(), "preview_view", {
    environment: "prod",
    translations: [reduce("previews", "pr-*"), { type: "hide-isolated" }],
  })) as Record<string, unknown>;
  // No node in the fixture has an edge, so every node is removed, the
  // account last, once its children are gone.
  t.same(result.nodes, { before: 4, after: 0 });
  t.same((result.effects as unknown[])[1], {
    type: "hide-isolated",
    removed: 3,
    ids: ["account", "api", "account-previews"],
  });
  t.same(result.warnings, [
    "hide-isolated (translations[1]) also removed the nodes that rule previews collapsed into, as they connect to nothing, so the view does not show them. Tell the user, or drop the rule.",
  ]);
});

t.test(
  "preview_view blames a removal, not a rule, when hide-isolated took a rule's nodes",
  async (t) => {
    const result = (await callTool(server(), "preview_view", {
      environment: "prod",
      translations: [{ type: "hide-isolated" }, reduce("previews", "pr-*")],
    })) as Record<string, unknown>;
    t.same(result.warnings, [
      "Rule previews collapsed nothing: the translations before it had already collapsed or removed the nodes it matches, leaving no two under one parent. Remove it, or move it before them.",
    ]);
  },
);

t.test(
  "preview_view names at most 10 of the nodes hide-isolated removed",
  async (t) => {
    const many = Array.from({ length: 15 }, (_, i) => `fn-${i}`);
    const store = makeStore([
      { ref: { id: "prod-20261205000000" }, graph: graph(...many) },
    ]);
    const views = memoryViews();
    const mcp = new McpServer({ name: "test", version: "1.0.0" });
    registerPreviewView(
      mcp,
      store,
      createStateResolver(store),
      views,
      serialisedUpdates(views),
    );
    const result = (await callTool(mcp, "preview_view", {
      environment: "prod",
      translations: [{ type: "hide-isolated" }],
    })) as { effects: { removed: number; ids: string[] }[] };
    t.equal(result.effects[0].removed, 16);
    t.equal(result.effects[0].ids.length, 10);
  },
);

t.test("preview_view warns when hide-isolated removed nothing", async (t) => {
  const connected = makeStore([
    {
      ref: { id: "prod-20261205000000" },
      graph: {
        nodes: [node("account", "account"), node("fn", "lambda", "account")],
        edges: [
          { id: "fn-account", source: "fn", target: "account", metadata: {} },
        ],
      },
    },
  ]);
  const views = memoryViews();
  const mcp = new McpServer({ name: "test", version: "1.0.0" });
  registerPreviewView(
    mcp,
    connected,
    createStateResolver(connected),
    views,
    serialisedUpdates(views),
  );
  t.same(
    (
      (await callTool(mcp, "preview_view", {
        environment: "prod",
        translations: [{ type: "hide-isolated" }],
      })) as Record<string, unknown>
    ).warnings,
    [
      "hide-isolated (translations[0]) removed nothing: every node has an edge or a child. Remove it.",
    ],
  );

  const result = (await callTool(server(), "preview_view", {
    environment: "prod",
    translations: [{ type: "hide-isolated" }, { type: "hide-isolated" }],
  })) as Record<string, unknown>;
  t.same((result.effects as unknown[])[1], {
    type: "hide-isolated",
    removed: 0,
    ids: [],
  });
  t.same(result.warnings, [
    "hide-isolated (translations[1]) removed nothing: translations[0] is also hide-isolated and had already removed every node connected to nothing. Remove this one.",
  ]);
});

t.test(
  "preview_view reports what remove removed, and the nodes inside",
  async (t) => {
    const result = (await callTool(server(), "preview_view", {
      environment: "prod",
      translations: [{ type: "remove", nodes: ["pr-1", "pr-2"] }],
    })) as Record<string, unknown>;
    t.same(result.nodes, { before: 4, after: 2 });
    t.same(result.effects, [
      { type: "remove", removed: 2, ids: ["pr-1", "pr-2"] },
    ]);
    t.notOk(result.warnings);

    const whole = (await callTool(server(), "preview_view", {
      environment: "prod",
      translations: [{ type: "remove", nodes: ["account"] }],
    })) as Record<string, unknown>;
    t.same(whole.effects, [
      { type: "remove", removed: 4, ids: ["account", "pr-1", "pr-2", "api"] },
    ]);
    t.same(whole.warnings, [
      "remove (translations[0]) also removed 3 nodes inside the ones it lists.",
    ]);
  },
);

t.test(
  "preview_view and fork_view refuse a remove of an id the graph does not hold",
  async (t) => {
    for (const tool of ["preview_view", "fork_view"]) {
      const views = memoryViews(quiet);
      const result = await callToolResult(server(views), tool, {
        environment: "prod",
        name: "trimmed",
        description: "prod without pr-1",
        translations: [{ type: "remove", nodes: ["pr-1", "pr-9"] }],
      });
      t.equal(result.isError, true, tool);
      t.match(
        result.content[0].type === "text" ? result.content[0].text : "",
        /remove \(translations\[0\]\) lists an id the graph does not hold\. pr-9 is not in the graph/,
      );
      t.same(views.stored.get("prod"), [quiet], `${tool} saves nothing`);
    }
  },
);

t.test(
  "preview_view names the translation that took a node remove lists",
  async (t) => {
    const result = await callToolResult(server(), "preview_view", {
      environment: "prod",
      translations: [
        reduce("previews", "pr-*"),
        { type: "remove", nodes: ["pr-1"] },
      ],
    });
    t.equal(result.isError, true);
    t.match(
      result.content[0].type === "text" ? result.content[0].text : "",
      "remove (translations[1]) lists an id the graph does not hold. pr-1 was collapsed by translations[0] (rule previews) into account-previews",
    );
  },
);

t.test(
  "preview_view shows a saved view, or tries a change to it",
  async (t) => {
    const saved = (await callTool(server(), "preview_view", {
      environment: "prod",
      view: "quiet",
    })) as Record<string, unknown>;
    t.same(saved.view, {
      name: "quiet",
      description: "prod with its PR previews collapsed",
      version: 1,
    });
    t.same(saved.translations, quiet.translations);

    const changed = (await callTool(server(), "preview_view", {
      environment: "prod",
      view: "quiet",
      translations: [reduce("everything", "*")],
    })) as Record<string, unknown>;
    t.same(changed.translations, [reduce("everything", "*")]);
    t.same(changed.nodes, { before: 4, after: 2 });
  },
);

t.test("preview_view tells the model what to fix", async (t) => {
  const errorOf = async (args: Record<string, unknown>, views?: ViewStore) => {
    const result = await callToolResult(server(views), "preview_view", args);
    t.equal(result.isError, true);
    return result.content[0].type === "text" ? result.content[0].text : "";
  };

  t.match(
    await errorOf({ translations: [reduce("a", "*")] }),
    /expected string, received undefined at environment/,
  );
  t.match(
    await errorOf({ environment: "dev", translations: [reduce("a", "*")] }),
    /No environment named dev. The environments are: prod, staging/,
  );
  t.match(
    await errorOf({ environment: "prod", view: "loud" }),
    /prod has no view named loud. Its views are: quiet/,
  );
  t.match(
    await errorOf({ environment: "prod", view: "loud" }, memoryViews()),
    /Its views are: none yet/,
  );
  t.match(
    await errorOf({ environment: "prod" }),
    /Give translations to try, a saved view, or both/,
  );
  t.match(
    await errorOf({
      environment: "prod",
      translations: [{ type: "reduce", rule: { id: "a", service: "lambda" } }],
    }),
    /either "glob" or "regex"/,
    "an invalid translation is refused with the schema's message",
  );
});

t.test(
  "fork_view saves a new view, leaving the others as they are",
  async (t) => {
    const views = memoryViews(quiet);
    const saved = await callTool(server(views), "fork_view", {
      environment: "prod",
      name: "loud",
      description: "prod with its functions collapsed",
      translations: [reduce("functions", "*")],
    });
    t.match(saved, {
      graph: { type: "view", environment: "prod", name: "loud" },
      pinned: { type: "pinned_view", id: "prod-20261205000000~loud@v1" },
      version: 1,
      nodes: { before: 4, after: 2 },
      effects: [{ type: "reduce", rule: "functions", collapsed: 3 }],
    });
    t.same(views.stored.get("prod"), [
      quiet,
      {
        name: "loud",
        description: "prod with its functions collapsed",
        translations: [reduce("functions", "*")],
        version: 1,
        lastRendered: { version: 1, snapshot: "prod-20261205000000" },
      },
    ]);
  },
);

t.test(
  "overwrite_view replaces a saved view at its next version",
  async (t) => {
    const views = memoryViews(quiet);
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "1.0.0" });
    await server(views).connect(serverTransport);
    await client.connect(clientTransport);
    t.teardown(() => client.close());
    const overwrite = async (description: string) => {
      const result = await client.callTool({
        name: "overwrite_view",
        arguments: {
          environment: "prod",
          name: "quiet",
          description,
          translations: [reduce("functions", "*")],
        },
      });
      const [block] = result.content as { text: string }[];
      return JSON.parse(block.text) as unknown;
    };

    // Saved at once, neither save loses the other's change.
    const [second, third] = await Promise.all([
      overwrite("second"),
      overwrite("third"),
    ]);
    // Read by name, the view is the same graph argument at every version.
    const graph = { type: "view", environment: "prod", name: "quiet" };
    t.match(second, {
      graph,
      pinned: { type: "pinned_view", id: "prod-20261205000000~quiet@v2" },
      version: 2,
    });
    t.match(third, {
      graph,
      pinned: { type: "pinned_view", id: "prod-20261205000000~quiet@v3" },
      version: 3,
    });
    t.same(views.stored.get("prod"), [
      {
        name: "quiet",
        description: "third",
        translations: [reduce("functions", "*")],
        version: 3,
        lastRendered: { version: 3, snapshot: "prod-20261205000000" },
      },
    ]);
  },
);

t.test(
  "fork_view and overwrite_view save nothing for the wrong name",
  async (t) => {
    const views = memoryViews(quiet);
    const errorOf = async (tool: string, args: Record<string, unknown>) => {
      const result = await callToolResult(server(views), tool, {
        environment: "prod",
        description: "d",
        translations: [reduce("functions", "*")],
        ...args,
      });
      t.equal(result.isError, true);
      return result.content[0].type === "text" ? result.content[0].text : "";
    };

    t.match(
      await errorOf("fork_view", { name: "quiet" }),
      /already a view named quiet. Ask the user whether to replace it \(overwrite_view\) or keep it and save the change under a new name \(fork_view\)/,
    );
    t.match(
      await errorOf("overwrite_view", { name: "loud" }),
      /no view named loud to overwrite. The views are: quiet. To save a new view, use fork_view/,
    );
    t.match(
      await errorOf("overwrite_view", { environment: "dev", name: "quiet" }),
      /No environment named dev/,
    );
    t.same(views.stored.get("prod"), [quiet]);
    t.notOk(views.stored.has("dev"));
  },
);

t.test(
  "preview_view records the snapshot a saved view was built over",
  async (t) => {
    const views = memoryViews(quiet);
    await callTool(server(views), "preview_view", {
      environment: "prod",
      translations: [reduce("functions", "*")],
    });
    await callTool(server(views), "preview_view", {
      environment: "prod",
      view: "quiet",
      translations: [reduce("functions", "*")],
    });
    t.same(
      views.stored.get("prod"),
      [quiet],
      "trying a change records nothing",
    );

    const previewed = (await callTool(server(views), "preview_view", {
      environment: "prod",
      view: "quiet",
    })) as { view: View };
    t.same(views.stored.get("prod"), [
      {
        ...quiet,
        lastRendered: { version: 1, snapshot: "prod-20261205000000" },
      },
    ]);
    t.notOk(
      "lastRendered" in previewed.view,
      "the response shows what was recorded before",
    );
  },
);

t.test(
  "a save is refused for its name before the snapshot is read",
  async (t) => {
    const snapshots = makeStore([
      { ref: { id: "prod-20261205000000" }, graph: graph("pr-1", "pr-2") },
    ]);
    const views = memoryViews(quiet);
    const store = withViews(snapshots, views);
    const mcp = new McpServer({ name: "test", version: "1.0.0" });
    registerSaveViews(
      mcp,
      store,
      createStateResolver(store),
      serialisedUpdates(views),
    );
    const save = (tool: string, name: string) =>
      callToolResult(mcp, tool, {
        environment: "prod",
        name,
        description: "prod, quieter",
        translations: [reduce("previews", "pr-*")],
      });

    const clash = await save("fork_view", "quiet");
    t.ok(clash.isError);
    t.match(clash.content, [{ text: /already a view named quiet/ }]);
    const missing = await save("overwrite_view", "other");
    t.ok(missing.isError);
    t.match(missing.content, [{ text: /no view named other to overwrite/ }]);

    t.equal(snapshots.gets.size, 0, "no graph was read");
    t.same(views.stored.get("prod"), [quiet], "and no view was changed");
  },
);
