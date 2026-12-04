import t from "tap";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createInfrascanMcpServer } from "./server";
import { buildServerInstructions } from "./instructions";
import { makeNode, makeState } from "./tools/test-helpers";
import type { ScanState } from "./tools/state";

async function connect(state: ScanState) {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "1.0.0" });
  await createInfrascanMcpServer(state).connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

t.test("the server sends instructions naming the graph's scope", async (t) => {
  const client = await connect(
    makeState([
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
  const client = await connect(makeState([]));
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
