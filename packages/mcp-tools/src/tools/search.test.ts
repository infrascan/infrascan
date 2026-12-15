import { test } from "tap";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Node } from "@infrascan/informational-serializer";
import { registerSearchInfrastructure } from "./search";
import {
  makeNode,
  makeState,
  resolveTo,
  callTool,
  TEST_GRAPH,
} from "./test-helpers";

function makeServer(nodes: Node[]) {
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerSearchInfrastructure(server, resolveTo(makeState(nodes)));
  return server;
}

interface Page {
  items: { id: string; name: string; nodeType: string; category: string }[];
  total: number;
  nextCursor?: string;
}

async function search(server: McpServer, input: Record<string, unknown>) {
  return (await callTool(server, "search_infrastructure", {
    graph: TEST_GRAPH,
    ...input,
  })) as Page | string;
}

const ids = (page: Page | string) =>
  typeof page === "string" ? page : page.items.map((item) => item.id);

function node(
  id: string,
  {
    region,
    zones,
    account = "111111111111",
    category = "compute",
  }: { region?: string; zones?: string[]; account?: string; category?: string },
): Node {
  return makeNode(id, id, {
    resource: { id, name: id, category },
    tenant: { provider: "aws", tenantId: account },
    ...(region != null ? { location: { code: region, zone: zones } } : {}),
  } as Partial<Node>);
}

const nodes = [
  node("eu-a", { region: "eu-west-1", zones: ["eu-west-1a"] }),
  node("eu-b-db", {
    region: "eu-west-1",
    zones: ["eu-west-1a", "eu-west-1b"],
    category: "database",
  }),
  node("us-a", { region: "us-east-1", zones: ["us-east-1a"] }),
  node("other-account", { region: "eu-west-1", account: "222222222222" }),
  node("global", {}), // no location component
];

test("search_infrastructure — filters by each attribute, returning summaries", async (t) => {
  const server = makeServer(nodes);

  t.same(await search(server, { region: "eu-west-1" }), {
    items: [
      { id: "eu-a", name: "eu-a", nodeType: "generic", category: "compute" },
      {
        id: "eu-b-db",
        name: "eu-b-db",
        nodeType: "generic",
        category: "database",
      },
      {
        id: "other-account",
        name: "other-account",
        nodeType: "generic",
        category: "compute",
      },
    ],
    total: 3,
  });
  t.same(ids(await search(server, { zone: "eu-west-1b" })), ["eu-b-db"]);
  t.same(ids(await search(server, { account: "222222222222" })), [
    "other-account",
  ]);
  t.same(ids(await search(server, { category: "database" })), ["eu-b-db"]);
});

test("search_infrastructure — a node must match every filter given", async (t) => {
  const server = makeServer(nodes);

  t.same(
    ids(
      await search(server, {
        region: "eu-west-1",
        zone: "eu-west-1a",
        category: "compute",
      }),
    ),
    ["eu-a"],
  );
});

test("search_infrastructure — with no filters, lists every node", async (t) => {
  const server = makeServer(nodes);
  t.equal(((await search(server, {})) as Page).total, nodes.length);
});

test("search_infrastructure — restates the filters when nothing matches", async (t) => {
  const server = makeServer(nodes);

  const result = await search(server, {
    region: "eu-west-1",
    category: "storage",
  });

  t.match(result, /No nodes found matching region eu-west-1, category storage/);
});

test("search_infrastructure — pages through every match with the cursor", async (t) => {
  const server = makeServer(
    Array.from({ length: 130 }, (_, i) =>
      node(`n-${i}`, { region: "eu-west-1" }),
    ),
  );

  const seen: string[] = [];
  let cursor: string | undefined;
  do {
    const page = (await search(server, {
      region: "eu-west-1",
      ...(cursor != null ? { cursor } : {}),
    })) as Page;
    seen.push(...page.items.map((item) => item.id));
    cursor = page.nextCursor;
  } while (cursor != null);

  t.same(
    seen,
    Array.from({ length: 130 }, (_, i) => `n-${i}`),
    "every node exactly once, in graph order",
  );
  await t.rejects(
    search(server, { region: "eu-west-1", cursor: "not-a-cursor" }),
    "rejects a malformed cursor",
  );
});

// ---------------------------------------------------------------------------
// network filters
// ---------------------------------------------------------------------------

const networked = [
  makeNode("nat", "nat", {
    network: {
      assignedAddresses: { ipv4: "10.0.0.5, 10.0.0.6" },
      securityGroups: ["sg-aaa111"],
      targetSubnets: ["subnet-a"],
    },
  }),
  makeNode("task", "task", {
    ecs: {
      task: {
        containers: [
          { networkInterfaces: [{ privateIpv4Address: "10.0.1.9" }] },
        ],
      },
    },
  } as Partial<Node>),
  makeNode("v6", "v6", {
    network: { assignedAddresses: { ipv6: "2001:db8::1" } },
    loadBalancers: [{ name: "api-prod" }],
  }),
  makeNode("malformed", "malformed", {
    network: { assignedAddresses: { ipv4: "not-an-ip" } },
    loadBalancers: [{ name: "web-prod" }],
  }),
  makeNode("plain", "plain"), // no network component
];

test("search_infrastructure — cidr matches blocks and bare addresses of either family", async (t) => {
  const server = makeServer(networked);

  t.same(ids(await search(server, { cidr: ["10.0.0.0/16"] })), ["nat", "task"]);
  t.same(ids(await search(server, { cidr: ["10.0.0.6"] })), ["nat"]);
  t.same(ids(await search(server, { cidr: ["2001:db8::1", "10.0.1.9"] })), [
    "task",
    "v6",
  ]);
});

test("search_infrastructure — matches security group, subnet and load balancer", async (t) => {
  const server = makeServer(networked);

  t.same(ids(await search(server, { securityGroup: "sg-aaa111" })), ["nat"]);
  t.same(ids(await search(server, { subnet: "subnet-a" })), ["nat"]);
  t.same(ids(await search(server, { loadBalancer: "api-prod" })), ["v6"]);
  t.same(ids(await search(server, { loadBalancer: "*-prod", match: "glob" })), [
    "v6",
    "malformed",
  ]);
});

test("search_infrastructure — rejects an unusable cidr or pattern with a clear message", async (t) => {
  const server = makeServer(networked);

  await t.rejects(search(server, { cidr: ["10.0.0.0/99x"] }));
  await t.rejects(search(server, { loadBalancer: "(", match: "regex" }));
});

// ---------------------------------------------------------------------------
// name and domain filters
// ---------------------------------------------------------------------------

const named = [
  makeNode("a", "prod-api", { dns: { domains: ["api.example.com."] } }),
  makeNode("b", "staging-api", {
    dns: { domains: ["api.staging.example.com"] },
  }),
  makeNode("c", "worker-01"),
  makeNode("d", "empty-dns", { dns: {} } as Partial<Node>),
];

test("search_infrastructure — matches names exactly, by glob or by regex", async (t) => {
  const server = makeServer(named);

  t.same(ids(await search(server, { name: "prod-api" })), ["a"]);
  t.same(ids(await search(server, { name: "*-api", match: "glob" })), [
    "a",
    "b",
  ]);
  t.same(ids(await search(server, { name: "worker-\\d+", match: "regex" })), [
    "c",
  ]);
});

const arns = [
  makeNode("arn:aws:lambda:us-east-1:123456789012:function:pr-1-api", "pr-1"),
  makeNode("arn:aws:lambda:eu-west-1:123456789012:function:pr-2-api", "pr-2"),
  makeNode("arn:aws:lambda:us-east-1:123456789012:function:orders", "orders"),
  makeNode(
    "arn:aws:ecs:us-east-1:123456789012:service/prod/orders",
    "orders-service",
  ),
];

test("search_infrastructure — matches ids exactly, by glob or by regex", async (t) => {
  const server = makeServer(arns);

  t.same(
    ids(
      await search(server, {
        id: "arn:aws:lambda:us-east-1:123456789012:function:orders",
      }),
    ),
    ["arn:aws:lambda:us-east-1:123456789012:function:orders"],
  );
  t.same(
    ids(
      await search(server, {
        id: "arn:aws:lambda:*:*:function:pr-*",
        match: "glob",
      }),
    ),
    [
      "arn:aws:lambda:us-east-1:123456789012:function:pr-1-api",
      "arn:aws:lambda:eu-west-1:123456789012:function:pr-2-api",
    ],
  );
  t.same(
    ids(await search(server, { id: "^arn:aws:ecs:.*/prod/", match: "regex" })),
    ["arn:aws:ecs:us-east-1:123456789012:service/prod/orders"],
  );
});

test("search_infrastructure — a glob * on an id does not cross a /", async (t) => {
  const server = makeServer(arns);

  t.match(
    await search(server, { id: "arn:aws:ecs:*", match: "glob" }),
    /^No nodes found matching id arn:aws:ecs:\*/,
  );
  t.same(
    ids(
      await search(server, {
        id: "arn:aws:ecs:*:*:service/prod/*",
        match: "glob",
      }),
    ),
    ["arn:aws:ecs:us-east-1:123456789012:service/prod/orders"],
  );
});

test("search_infrastructure — matches domains, ignoring a recorded trailing dot", async (t) => {
  const server = makeServer(named);

  t.same(ids(await search(server, { domain: "api.example.com" })), ["a"]);
  t.same(
    ids(await search(server, { domain: "*.example.com", match: "glob" })),
    ["a", "b"],
    "a glob * spans dots, so it covers every subdomain",
  );
});
