import t from "tap";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  CallToolResultSchema,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";
import type { InformationalGraph } from "@infrascan/informational-serializer";
import {
  createInfrascanMcpServer,
  type InfrascanMcpServerOptions,
} from "./server";
import { SERVER_INSTRUCTIONS, VIEW_INSTRUCTIONS } from "./instructions";
import type { GraphRef, GraphStore } from "./store";
import type { View, ViewStore } from "./views";
import { makeNode, makeStore } from "./tools/test-helpers";

async function connect(store: GraphStore, options?: InfrascanMcpServerOptions) {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "1.0.0" });
  await createInfrascanMcpServer(store, options).connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

async function call(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
): Promise<CallToolResult> {
  return CallToolResultSchema.parse(
    await client.callTool({ name, arguments: args }),
  );
}

function text(result: CallToolResult): string {
  const block = result.content.find((b) => b.type === "text");
  return block?.type === "text" ? block.text : "";
}

/** The graph argument that names a snapshot. */
const snapshot = (id: string) => ({ type: "snapshot", id });

const graphOf = (...names: string[]): InformationalGraph => ({
  nodes: names.map((name) => makeNode(`arn:${name}`, name)),
  edges: [],
});

const prod = {
  ref: { id: "prod-20261205143012" },
  graph: graphOf("orders-api"),
};
const prodOlder = {
  ref: { id: "prod-20261201090000" },
  graph: graphOf("orders-api", "legacy-worker"),
};
const staging = {
  ref: { id: "staging-eu-20261204110000" },
  graph: graphOf("orders-api", "orders-db"),
};

t.test("the instructions are fixed text pointing at list_graphs", async (t) => {
  const client = await connect(makeStore([]));
  t.teardown(() => client.close());

  const instructions = client.getInstructions() ?? "";
  t.equal(instructions, SERVER_INSTRUCTIONS);
  t.match(instructions, "cloud infrastructure");
  t.match(instructions, "Call list_graphs first");
  t.match(instructions, "point-in-time");
  const { tools } = await client.listTools();
  tools.forEach((tool) => t.match(instructions, tool.name));
});

t.test("every tool has a title and read-only annotations", async (t) => {
  const client = await connect(makeStore([]));
  t.teardown(() => client.close());

  const { tools } = await client.listTools();
  t.ok(tools.length > 1);
  tools.forEach((tool) => {
    t.ok(tool.title, `${tool.name} has a title`);
    t.match(tool.annotations, {
      readOnlyHint: true,
      idempotentHint: true,
      openWorldHint: false,
    });
  });
});

t.test("every query tool requires a typed graph argument", async (t) => {
  const client = await connect(makeStore([prod]));
  t.teardown(() => client.close());

  const { tools } = await client.listTools();
  tools
    .filter((tool) => tool.name !== "list_graphs")
    .forEach((tool) => {
      const graph = tool.inputSchema.properties?.graph as {
        oneOf?: unknown[];
        anyOf?: unknown[];
      };
      t.equal(
        (graph.oneOf ?? graph.anyOf)?.length,
        3,
        `${tool.name}: graph is a snapshot, a view or a pinned view`,
      );
      t.ok(
        tool.inputSchema.required?.includes("graph"),
        `${tool.name}: graph is required`,
      );
    });

  // Even with one snapshot, the model names the graph it means.
  const result = await call(client, "search_infrastructure", {});
  t.ok(result.isError);
  t.match(text(result), /Input validation error.*graph/);
});

t.test("list_graphs lists by environment, latest first", async (t) => {
  const scans = [
    {
      account: "123456789012",
      regions: ["eu-west-1"],
      defaultRegion: "eu-west-1",
    },
  ];
  const client = await connect(
    makeStore([
      prodOlder,
      { ...staging, ref: { ...staging.ref, scans } },
      prod,
    ]),
  );
  t.teardown(() => client.close());

  const { environments, graphs } = JSON.parse(
    text(await call(client, "list_graphs")),
  ) as { environments: unknown; graphs: GraphRef[] };
  t.same(environments, [
    { name: "prod", latest: "prod-20261205143012" },
    { name: "staging-eu", latest: "staging-eu-20261204110000" },
  ]);
  t.same(
    graphs.map((ref) => ref.id),
    ["prod-20261205143012", "prod-20261201090000", "staging-eu-20261204110000"],
  );
  t.match(graphs[2], {
    environment: "staging-eu",
    startedAt: String,
    completedAt: String,
    scans,
  });
});

t.test(
  "a view is listed after its snapshot and read through the graph argument",
  async (t) => {
    const store = makeStore([
      {
        ref: { id: "prod-20261205143012" },
        graph: graphOf("pr-1-api", "pr-2-api", "orders-api"),
      },
    ]);
    const views: ViewStore = {
      read: async () => [
        {
          name: "no-previews",
          description: "prod without PR previews",
          version: 1,
          translations: [
            {
              type: "reduce",
              rule: { id: "previews", service: "compute", glob: "arn:pr-*" },
            },
          ],
        },
      ],
      write: async () => {},
    };
    const client = await connect(store, { views });
    t.teardown(() => client.close());

    t.equal(
      client.getInstructions(),
      `${SERVER_INSTRUCTIONS}\n\n${VIEW_INSTRUCTIONS}`,
      "the instructions say how to write views",
    );
    const { tools } = await client.listTools();
    ["preview_view", "fork_view", "overwrite_view"].forEach((name) => {
      const tool = tools.find((candidate) => candidate.name === name);
      t.ok(tool);
      t.match(VIEW_INSTRUCTIONS, name);
      // Even with one environment, the model names the one it means.
      t.ok(
        tool?.inputSchema.required?.includes("environment"),
        `${name}: environment is required`,
      );
    });
    const annotationsOf = (name: string) =>
      tools.find((tool) => tool.name === name)?.annotations;
    t.match(
      annotationsOf("fork_view"),
      { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      "fork_view only adds a view",
    );
    t.match(
      annotationsOf("overwrite_view"),
      { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      "overwrite_view replaces one",
    );
    tools.forEach(({ name, title, annotations }) => {
      const writes = ["preview_view", "fork_view", "overwrite_view"].includes(
        name,
      );
      t.equal(annotations?.readOnlyHint, !writes, `${name} readOnlyHint`);
      t.equal(annotations?.openWorldHint, false, `${name} reaches no API`);
      if (writes) t.match(title, /metadata only/, `${name} title`);
    });

    const { environments, graphs } = JSON.parse(
      text(await call(client, "list_graphs")),
    ) as { environments: unknown; graphs: GraphRef[] };
    t.same(
      environments,
      [{ name: "prod", latest: "prod-20261205143012" }],
      "a view is never an environment's latest snapshot",
    );
    t.equal(graphs.length, 2);
    t.equal(graphs[0].id, "prod-20261205143012", "the snapshot comes first");
    t.match(graphs[1], {
      id: "prod-20261205143012~no-previews@v1",
      view: {
        name: "no-previews",
        version: 1,
        description: "prod without PR previews",
        snapshot: "prod-20261205143012",
      },
    });

    const ids = async (args: Record<string, unknown>) =>
      (
        JSON.parse(text(await call(client, "search_infrastructure", args))) as {
          items: { id: string }[];
        }
      ).items.map((item) => item.id);
    const view = { type: "view", environment: "prod", name: "no-previews" };
    t.same(await ids({ graph: view }), ["arn:orders-api", "previews"]);
    t.same(await ids({ graph: { type: "pinned_view", id: graphs[1].id } }), [
      "arn:orders-api",
      "previews",
    ]);
    t.same(
      await ids({ graph: snapshot(graphs[0].id) }),
      ["arn:pr-1-api", "arn:pr-2-api", "arn:orders-api"],
      "the snapshot holds every resource",
    );
  },
);

t.test("list_graphs says when there are no graphs", async (t) => {
  const client = await connect(makeStore([]));
  t.teardown(() => client.close());

  const result = await call(client, "list_graphs");
  t.notOk(result.isError);
  t.match(text(result), "no graphs yet");
});

t.test("a tool errors for an unknown snapshot id", async (t) => {
  for (const store of [makeStore([]), makeStore([prod])]) {
    const client = await connect(store);
    const result = await call(client, "search_infrastructure", {
      graph: snapshot("prod-20990101000000"),
    });
    await client.close();
    t.ok(result.isError);
    t.match(text(result), "No snapshot with id prod-20990101000000");
    t.match(text(result), "list_graphs");
  }
});

t.test(
  "a tool names the environments for a view of an unknown one",
  async (t) => {
    const client = await connect(makeStore([prod, staging]));
    t.teardown(() => client.close());

    const result = await call(client, "search_infrastructure", {
      graph: { type: "view", environment: "stage", name: "quiet" },
    });
    t.ok(result.isError);
    t.equal(
      text(result),
      "No environment named stage. The environments are: prod, staging-eu.",
    );
  },
);

t.test(
  "summarise_infrastructure counts as isolated what hide-isolated removes",
  async (t) => {
    // orders-api calls orders-db; legacy-worker is connected to nothing.
    const connectedProd = {
      ref: { id: "prod-20261205143012" },
      graph: {
        ...graphOf("orders-api", "orders-db", "legacy-worker"),
        edges: [
          {
            id: "api-db",
            source: "arn:orders-api",
            target: "arn:orders-db",
            metadata: {},
          },
        ],
      },
    };
    const stored: { views: View[] } = { views: [] };
    const views: ViewStore = {
      read: async () => stored.views,
      write: async (_, written) => {
        stored.views = written;
      },
    };
    const client = await connect(makeStore([connectedProd]), { views });
    t.teardown(() => client.close());
    const summarise = async (graph: unknown) =>
      JSON.parse(
        text(await call(client, "summarise_infrastructure", { graph })),
      );

    const summary = await summarise(snapshot(connectedProd.ref.id));
    t.same(summary, {
      nodes: 3,
      isolated: 1,
      categories: [{ category: "compute", count: 3, isolated: 1 }],
    });

    const saved = JSON.parse(
      text(
        await call(client, "fork_view", {
          environment: "prod",
          name: "connected",
          description: "prod without what connects to nothing",
          translations: [{ type: "hide-isolated" }],
        }),
      ),
    );
    t.equal(
      saved.effects[0].removed,
      summary.isolated,
      "the summary predicts what hide-isolated removes",
    );
    t.same(
      await summarise(saved.graph),
      {
        nodes: 2,
        isolated: 0,
        categories: [{ category: "compute", count: 2, isolated: 0 }],
      },
      "a view is summarised as it is",
    );
  },
);

t.test("a graph's type must match its id", async (t) => {
  const client = await connect(makeStore([prod]));
  t.teardown(() => client.close());

  const viewId = "prod-20261205143012~no-previews@v1";
  for (const graph of [
    snapshot(viewId),
    { type: "pinned_view", id: prod.ref.id },
  ]) {
    const result = await call(client, "search_infrastructure", { graph });
    t.ok(result.isError, `${graph.type} ${graph.id} is refused`);
    t.match(text(result), "Input validation error");
  }
});

t.test("two graph ids compare two snapshots", async (t) => {
  const client = await connect(makeStore([prod, prodOlder, staging]));
  t.teardown(() => client.close());

  const search = async (id: string) =>
    text(await call(client, "search_infrastructure", { graph: snapshot(id) }));
  t.notMatch(await search(prod.ref.id), "legacy-worker");
  t.match(await search(prodOlder.ref.id), "legacy-worker");
  t.match(await search(staging.ref.id), "orders-db");
});

t.test(
  "each graph is loaded once and then served from the cache",
  async (t) => {
    const store = makeStore([prod, staging]);
    const client = await connect(store);
    t.teardown(() => client.close());

    for (let i = 0; i < 3; i += 1) {
      await call(client, "search_infrastructure", {
        graph: snapshot(prod.ref.id),
      });
      await call(client, "summarise_infrastructure", {
        graph: snapshot(staging.ref.id),
      });
    }
    t.same(Object.fromEntries(store.gets), {
      [prod.ref.id]: 1,
      [staging.ref.id]: 1,
    });
  },
);

t.test("graphs added after the server started are served", async (t) => {
  const snapshots = [prod];
  const store: GraphStore = {
    list: async () => makeStore(snapshots).list(),
    get: async (id) => makeStore(snapshots).get(id),
  };
  const client = await connect(store);
  t.teardown(() => client.close());

  const searchResult = await call(client, "search_infrastructure", {
    graph: snapshot(prod.ref.id),
  });
  t.notOk(searchResult.isError);
  snapshots.push(staging);
  t.match(text(await call(client, "list_graphs")), staging.ref.id);
  t.match(
    text(
      await call(client, "search_infrastructure", {
        graph: snapshot(staging.ref.id),
      }),
    ),
    "orders-db",
  );
});

t.test("a failed load is not cached", async (t) => {
  let fail = true;
  const inner = makeStore([prod]);
  const store: GraphStore = {
    list: inner.list,
    get: async (id) => {
      if (fail) throw new Error("disk on fire");
      return inner.get(id);
    },
  };
  const client = await connect(store);
  t.teardown(() => client.close());

  const failed = await call(client, "search_infrastructure", {
    graph: snapshot(prod.ref.id),
  });
  t.ok(failed.isError);
  t.match(text(failed), "disk on fire");
  fail = false;
  const retried = await call(client, "search_infrastructure", {
    graph: snapshot(prod.ref.id),
  });
  t.notOk(retried.isError);
});
