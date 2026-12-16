import t from "tap";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { ClientCapabilities } from "@modelcontextprotocol/sdk/types.js";
import type {
  InformationalGraph,
  Node,
} from "@infrascan/informational-serializer";
import { createInfrascanMcpServer } from "../server";
import type { View } from "../views";
import {
  callTool as callAnyTool,
  callToolResult as callAnyToolResult,
  makeStore,
} from "./test-helpers";
import { EXTENSION_ID } from "@modelcontextprotocol/ext-apps/server";
import {
  clientDrawsViewApp,
  shownGraph,
  VIEW_APP_MIME_TYPE,
  VIEW_APP_URI,
} from "./view-app";

/** The capabilities of a client that draws MCP Apps. */
const DRAWS_APPS: ClientCapabilities = {
  extensions: { [EXTENSION_ID]: { mimeTypes: [VIEW_APP_MIME_TYPE] } },
};

/** Calls a tool as a client that draws MCP Apps. */
const callTool = (...args: Parameters<typeof callAnyTool>) =>
  callAnyTool(args[0], args[1], args[2], args[3] ?? DRAWS_APPS);
const callToolResult = (...args: Parameters<typeof callAnyToolResult>) =>
  callAnyToolResult(args[0], args[1], args[2], args[3] ?? DRAWS_APPS);

const ACCOUNT = "123456789012";

function node(
  id: string,
  category: string,
  overrides: Partial<Node> = {},
): Node {
  return {
    $graph: { id, label: id, nodeType: category, nodeClass: "visual" },
    resource: { id, name: id, category },
    tenant: { provider: "aws", tenantId: ACCOUNT },
    location: { code: "eu-west-1" },
    ...overrides,
  } as Node;
}

const region = `${ACCOUNT}-eu-west-1`;

const graph: InformationalGraph = {
  nodes: [
    node(ACCOUNT, "account", { location: undefined }),
    node(region, "region", {
      $graph: {
        id: region,
        label: region,
        nodeType: "region",
        nodeClass: "visual",
        parent: ACCOUNT,
      },
    } as Partial<Node>),
    node("pr-1", "lambda"),
    node("pr-2", "lambda"),
    node("api", "lambda"),
    node("queue", "sqs"),
    node("sg-1", "security-group", {
      $graph: {
        id: "sg-1",
        label: "sg-1",
        nodeType: "security-group",
        nodeClass: "informational",
      },
    } as Partial<Node>),
  ],
  edges: [
    { id: "e1", name: "sends", source: "api", target: "queue" },
    { id: "e2", name: "allows", source: "sg-1", target: "api" },
  ] as InformationalGraph["edges"],
};

const reduce = {
  type: "reduce" as const,
  rule: { id: "previews", service: "lambda", glob: "pr-*" },
};

const quiet: View = {
  name: "quiet",
  description: "prod with its PR previews collapsed",
  version: 1,
  translations: [reduce],
};

function server(...prod: View[]) {
  const stored = new Map<string, View[]>([["prod", prod]]);
  const mcp = createInfrascanMcpServer(
    makeStore([{ ref: { id: "prod-20261205000000" }, graph }]),
    {
      views: {
        read: async (environment) => stored.get(environment) ?? [],
        write: async (environment, views) => {
          stored.set(environment, views);
        },
      },
      app: { html: () => "<!doctype html><title>app</title>" },
    },
  );
  return { mcp, stored };
}

async function connect(
  mcp: ReturnType<typeof server>["mcp"],
  capabilities: ClientCapabilities = DRAWS_APPS,
) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await mcp.connect(serverSide);
  const client = new Client(
    { name: "test", version: "1.0.0" },
    { capabilities },
  );
  await client.connect(clientSide);
  return client;
}

t.test("shownGraph keeps what is drawn", (t) => {
  const shown = shownGraph(graph);
  t.same(
    shown.nodes.map(({ id, parent }) => [id, parent]),
    [
      [ACCOUNT, undefined],
      [region, ACCOUNT],
      ["pr-1", region],
      ["pr-2", region],
      ["api", region],
      ["queue", region],
    ],
    "informational nodes are left out, and nodes sit in their region",
  );
  t.same(shown.nodes[2], {
    id: "pr-1",
    parent: region,
    label: "pr-1",
    type: "lambda",
    data: { category: "lambda" },
  });
  t.same(
    shown.edges,
    [{ id: "e1", source: "api", target: "queue", label: "sends" }],
    "an edge to a node that is left out is left out too",
  );
  t.end();
});

t.test("the app's page is served as an MCP App", async (t) => {
  const client = await connect(server().mcp);
  const { tools } = await client.listTools();
  const show = tools.find((tool) => tool.name === "show_view");
  t.same(show?._meta, {
    ui: { resourceUri: VIEW_APP_URI },
    "ui/resourceUri": VIEW_APP_URI,
  });
  const load = tools.find((tool) => tool.name === "load_view_graph");
  t.same(load?._meta, {
    ui: { resourceUri: VIEW_APP_URI, visibility: ["app"] },
    "ui/resourceUri": VIEW_APP_URI,
  });
  const { contents } = await client.readResource({ uri: VIEW_APP_URI });
  t.equal(contents[0].mimeType, VIEW_APP_MIME_TYPE);
  t.equal(
    (contents[0] as { text?: string }).text,
    "<!doctype html><title>app</title>",
  );
  t.match(client.getInstructions(), "show_view");
  t.end();
});

t.test("clientDrawsViewApp reads the MCP Apps extension", (t) => {
  t.ok(clientDrawsViewApp(DRAWS_APPS));
  t.ok(
    clientDrawsViewApp({
      extensions: {
        [EXTENSION_ID]: { mimeTypes: ["text/html", VIEW_APP_MIME_TYPE] },
      },
    }),
  );
  t.notOk(clientDrawsViewApp(undefined));
  t.notOk(clientDrawsViewApp({}));
  t.notOk(clientDrawsViewApp({ extensions: {} }));
  t.notOk(
    clientDrawsViewApp({ extensions: { [EXTENSION_ID]: {} } }),
    "the extension without the app's MIME type",
  );
  t.notOk(
    clientDrawsViewApp({
      extensions: { [EXTENSION_ID]: { mimeTypes: ["text/html"] } },
    }),
  );
  t.notOk(
    clientDrawsViewApp({
      extensions: { [EXTENSION_ID]: { mimeTypes: VIEW_APP_MIME_TYPE } },
    }),
    "MIME types that are not a list",
  );
  t.end();
});

for (const [name, capabilities] of [
  ["no extensions", {}],
  [
    "the extension without the app's MIME type",
    {
      extensions: { [EXTENSION_ID]: { mimeTypes: ["text/html"] } },
    },
  ],
] as [string, ClientCapabilities][]) {
  t.test(`a client advertising ${name} is not offered the app`, async (t) => {
    const { mcp } = server();
    const client = await connect(mcp, capabilities);
    t.teardown(() => client.close());
    const { tools } = await client.listTools();
    t.notOk(tools.some((tool) => tool.name === "show_view"));
    t.notOk(tools.some((tool) => tool.name === "load_view_graph"));
    t.ok(
      tools.some((tool) => tool.name === "preview_view"),
      "the other view tools are still offered",
    );
    const { resources } = await client.listResources();
    t.notOk(resources.some((resource) => resource.uri === VIEW_APP_URI));
    await t.rejects(client.readResource({ uri: VIEW_APP_URI }));
    t.notMatch(client.getInstructions(), "show_view");
    t.match(client.getInstructions(), "preview_view");
    const shown = await callAnyToolResult(
      server().mcp,
      "show_view",
      { environment: "prod" },
      capabilities,
    );
    t.equal(shown.isError, true);
    t.same(
      mcp.server.getClientCapabilities(),
      capabilities,
      "the server still records the client's capabilities",
    );
  });
}

t.test("a client advertising MCP Apps is offered the app", async (t) => {
  const { mcp } = server();
  const client = await connect(mcp);
  t.teardown(() => client.close());
  const { tools } = await client.listTools();
  t.ok(tools.some((tool) => tool.name === "show_view"));
  const { resources } = await client.listResources();
  t.ok(resources.some((resource) => resource.uri === VIEW_APP_URI));
  t.same(mcp.server.getClientCapabilities(), DRAWS_APPS);
  t.ok(client.getServerVersion(), "initialize is answered as usual");
});

t.test("without an app, the server offers no show_view", async (t) => {
  const mcp = createInfrascanMcpServer(
    makeStore([{ ref: { id: "prod-20261205000000" }, graph }]),
    { views: { read: async () => [], write: async () => undefined } },
  );
  const client = await connect(mcp);
  const { tools } = await client.listTools();
  t.notOk(tools.some((tool) => tool.name === "show_view"));
  t.notMatch(client.getInstructions(), "show_view");
  t.end();
});

t.test("show_view reports to the model without the graph", async (t) => {
  const whole = (await callTool(server().mcp, "show_view", {
    environment: "prod",
  })) as Record<string, unknown>;
  t.match(whole, {
    environment: "prod",
    snapshot: "prod-20261205000000",
    translations: [],
    nodes: { before: 7, after: 7 },
    effects: [],
  });
  t.notOk("graph" in whole, "the model is not sent the nodes");
  t.type(whole.shown, "string");

  const tried = await callTool(server().mcp, "show_view", {
    environment: "prod",
    translations: [reduce],
  });
  t.match(tried, {
    translations: [reduce],
    nodes: { before: 7, after: 6 },
    effects: [{ type: "reduce", rule: "previews", collapsed: 2 }],
  });
  t.end();
});

t.test("load_view_graph gives the app the graph to draw", async (t) => {
  const { mcp, stored } = server(quiet);
  const loaded = (await callTool(mcp, "load_view_graph", {
    environment: "prod",
    view: "quiet",
  })) as {
    view: unknown;
    translations: unknown;
    graph: ReturnType<typeof shownGraph>;
  };
  t.same(loaded.view, {
    name: "quiet",
    description: quiet.description,
    version: 1,
  });
  t.same(loaded.translations, [reduce]);
  const collapsed = loaded.graph.nodes.find(
    (shown) => shown.data.rule === "previews",
  );
  t.match(collapsed, {
    label: /\(2\)$/,
    data: { category: "lambda", rule: "previews", count: 2 },
  });
  t.notOk(loaded.graph.nodes.some((shown) => shown.id === "pr-1"));
  t.same(
    stored.get("prod")?.[0].lastRendered,
    { version: 1, snapshot: "prod-20261205000000" },
    "showing a saved view as it is records what it was built over",
  );

  const changed = (await callTool(server(quiet).mcp, "load_view_graph", {
    environment: "prod",
    view: "quiet",
    translations: [{ type: "remove", nodes: ["queue"] }],
  })) as { graph: ReturnType<typeof shownGraph> };
  t.notOk(changed.graph.nodes.some((shown) => shown.id === "queue"));
  t.ok(
    changed.graph.nodes.some((shown) => shown.id === "pr-1"),
    "translations given with a view replace its own",
  );
  t.end();
});

t.test("what cannot be shown is an error the app can show", async (t) => {
  const unknown = await callToolResult(server().mcp, "load_view_graph", {
    environment: "nope",
  });
  t.equal(unknown.isError, true);
  t.match(JSON.stringify(unknown.content), "No environment named nope");

  const missing = await callToolResult(server().mcp, "show_view", {
    environment: "prod",
    translations: [{ type: "remove", nodes: ["not-there"] }],
  });
  t.equal(missing.isError, true);
  t.match(JSON.stringify(missing.content), "not-there");
  t.end();
});
