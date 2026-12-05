import t from "tap";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createInfrascanMcpServer } from "./server";
import { buildServerInstructions } from "./instructions";
import { makeNode, makeProvider, makeState } from "./tools/test-helpers";
import { buildScanState, type ScanState } from "./tools/state";
import type { StateProvider } from "./providers/types";
import { UnknownEnvironmentError } from "./providers/errors";

async function connect(provider: StateProvider) {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "1.0.0" });
  await (await createInfrascanMcpServer(provider)).connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

t.test("the server sends instructions naming the graph's scope", async (t) => {
  const client = await connect(
    makeProvider([
      makeNode("a", "orders-api", {
        location: { code: "us-east-1" },
      }),
      makeNode("b", "orders-db", {
        location: { code: "eu-west-1" },
        tenant: { provider: "aws", tenantId: "210987654321" },
      }),
    ]),
  );
  t.teardown(() => client.close());

  const instructions = client.getInstructions() ?? "";
  t.match(instructions, "cloud infrastructure");
  t.match(instructions, "2 resources");
  t.match(instructions, "provider aws");
  t.match(instructions, "accounts 123456789012, 210987654321");
  t.match(instructions, "regions us-east-1, eu-west-1");
  t.match(instructions, "point-in-time");
  const { tools } = await client.listTools();
  tools.forEach((tool) => t.match(instructions, tool.name));
});

t.test("instructions cap long lists and handle an empty graph", async (t) => {
  const nodes = Array.from({ length: 12 }, (_, i) =>
    makeNode(`n${i}`, `n${i}`, { location: { code: `region-${i}` } }),
  );
  t.match(buildServerInstructions(makeState(nodes)), "region-9 and 2 more");
  t.match(buildServerInstructions(makeState([])), "This graph is empty");
});

t.test("every tool has a title and read-only annotations", async (t) => {
  const client = await connect(makeProvider([]));
  t.teardown(() => client.close());

  const { tools } = await client.listTools();
  t.ok(tools.length > 0);
  tools.forEach((tool) => {
    t.ok(tool.title, `${tool.name} has a title`);
    t.match(tool.annotations, {
      readOnlyHint: true,
      idempotentHint: true,
      openWorldHint: false,
    });
  });
});

t.test("tools read the provider's state on every call", async (t) => {
  const states = [
    buildScanState({ nodes: [makeNode("a", "orders-api")], edges: [] }),
    buildScanState({
      nodes: [makeNode("a", "orders-api"), makeNode("b", "orders-db")],
      edges: [],
    }),
  ];
  let current = 0;
  // An async provider whose graph changes after the server starts.
  const client = await connect({
    listEnvironments: () => [{ id: "default", isDefault: true }],
    getState: async () => states[current],
  });
  t.teardown(() => client.close());

  const search = async () => {
    const result = await client.callTool({
      name: "search_infrastructure",
      arguments: {},
    });
    const [block] = result.content as { type: "text"; text: string }[];
    return JSON.parse(block.text).total;
  };

  t.match(client.getInstructions(), "1 resource");
  t.equal(await search(), 1);
  current = 1;
  t.equal(await search(), 2);
});

t.test("a provider that fails returns a tool error", async (t) => {
  let fail = false;
  const state = makeState([makeNode("a", "orders-api")]);
  const client = await connect({
    listEnvironments: () => [{ id: "default", isDefault: true }],
    getState: () => {
      if (fail) throw new Error("The graph could not be loaded.");
      return state;
    },
  });
  t.teardown(() => client.close());

  fail = true;
  const result = await client.callTool({
    name: "get_available_categories",
    arguments: {},
  });
  t.equal(result.isError, true);
  t.match(JSON.stringify(result.content), "The graph could not be loaded.");
});

/** Serves a graph per environment, recording each selection getState receives. */
function multiEnvironmentProvider() {
  const states: Record<string, ScanState> = {
    production: makeState([
      makeNode("prod-api", "orders-api", { location: { code: "us-east-1" } }),
    ]),
    staging: makeState([
      makeNode("staging-api", "orders-api", {
        location: { code: "eu-west-1" },
      }),
      makeNode("staging-db", "orders-db", { location: { code: "eu-west-1" } }),
    ]),
  };
  const selections: (string | undefined)[] = [];
  const provider: StateProvider = {
    listEnvironments: async () => [
      { id: "production", isDefault: true, description: "Live traffic." },
      { id: "staging" },
    ],
    getState: async (environment) => {
      selections.push(environment);
      const id = environment ?? "production";
      const state = states[id];
      if (state == null) {
        throw new UnknownEnvironmentError(id, Object.keys(states));
      }
      return state;
    },
  };
  return { provider, selections };
}

async function textOf(
  client: Client,
  name: string,
  args: Record<string, unknown>,
) {
  const result = await client.callTool({ name, arguments: args });
  const [block] = result.content as { type: "text"; text: string }[];
  return { isError: result.isError, text: block.text };
}

t.test("list_environments lists the provider's environments", async (t) => {
  const { provider } = multiEnvironmentProvider();
  const client = await connect(provider);
  t.teardown(() => client.close());

  const { text } = await textOf(client, "list_environments", {});
  t.same(JSON.parse(text), {
    environments: [
      { id: "production", isDefault: true, description: "Live traffic." },
      { id: "staging" },
    ],
  });
});

t.test("every tool passes the environment selection to getState", async (t) => {
  const { provider, selections } = multiEnvironmentProvider();
  const client = await connect(provider);
  t.teardown(() => client.close());
  selections.length = 0;

  const calls: [string, Record<string, unknown>][] = [
    ["search_infrastructure", {}],
    ["get_infrastructure_entities", { ids: ["staging-db"] }],
    ["get_neighbouring_node_ids", { id: "staging-db", depth: 1 }],
    ["get_available_categories", {}],
    ["list_vpc_resources", { vpcId: "vpc-0123456789abcdef0" }],
  ];
  for (const [name, args] of calls) {
    const { isError } = await textOf(client, name, {
      ...args,
      environment: "staging",
    });
    t.notOk(isError, `${name} succeeds`);
  }
  t.same(
    selections,
    calls.map(() => "staging"),
  );

  const staging = await textOf(client, "search_infrastructure", {
    environment: "staging",
  });
  t.equal(JSON.parse(staging.text).total, 2);
  const byDefault = await textOf(client, "search_infrastructure", {});
  t.equal(JSON.parse(byDefault.text).total, 1);
  t.equal(selections.at(-1), undefined, "no selection means the default");
});

t.test(
  "an unknown environment returns a tool error naming the others",
  async (t) => {
    const { provider } = multiEnvironmentProvider();
    const client = await connect(provider);
    t.teardown(() => client.close());

    const { isError, text } = await textOf(client, "search_infrastructure", {
      environment: "dev",
    });
    t.equal(isError, true);
    t.match(text, 'No environment "dev"');
    t.match(text, "production, staging");
  },
);

t.test(
  "instructions name the environments when there are several",
  async (t) => {
    const { provider } = multiEnvironmentProvider();
    const client = await connect(provider);
    t.teardown(() => client.close());

    const instructions = client.getInstructions() ?? "";
    t.match(instructions, "2 environments");
    t.match(instructions, "production (default), staging");
    t.match(instructions, "regions us-east-1");
    t.notMatch(instructions, "eu-west-1", "scope is the default environment's");

    const single = await connect(makeProvider([]));
    t.teardown(() => single.close());
    t.notMatch(single.getInstructions() ?? "", "environments, each");
  },
);
