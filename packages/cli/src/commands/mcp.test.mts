import { spawnSync } from "node:child_process";
import { rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, type Test } from "tap";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

// Runs the built CLI, as an MCP client would: build the package before testing.
const CLI = join(process.cwd(), "dist", "index.mjs");

function node(id: string, name: string) {
  return {
    $graph: { id, label: name, nodeType: "generic", nodeClass: "visual" },
    resource: { id, name, category: "compute" },
    tenant: { provider: "aws", tenantId: "123456789012" },
  };
}

const graph = {
  nodes: [node("arn:a", "api"), node("arn:b", "worker")],
  edges: [],
};

test("mcp serves the graph tools over stdio", async (t) => {
  const dir = t.testdir({ "graph.informational.json": JSON.stringify(graph) });
  const client = new Client({ name: "test-client", version: "1.0.0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [CLI, "mcp", "--input", join(dir, "graph.informational.json")],
      stderr: "ignore",
    }),
  );
  t.teardown(() => client.close());

  const result = await client.callTool({
    name: "search_infrastructure",
    arguments: { name: "worker" },
  });

  t.match(result, { content: [{ type: "text", text: /arn:b/ }] });
  t.notMatch(result, { content: [{ type: "text", text: /arn:a/ }] });
});

async function serve(t: Test, graphPath: string) {
  const client = new Client({ name: "test-client", version: "1.0.0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [CLI, "mcp", "--input", graphPath],
      stderr: "ignore",
    }),
  );
  t.teardown(() => client.close());
  return client;
}

async function callText(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
) {
  const result = (await client.callTool({ name, arguments: args })) as {
    content: { type: string; text: string }[];
    isError?: boolean;
  };
  return { text: result.content[0]?.text ?? "", isError: result.isError };
}

test("mcp lists the graph file as one snapshot", async (t) => {
  const scans = [
    {
      account: "123456789012",
      regions: ["eu-west-1"],
      defaultRegion: "eu-west-1",
    },
  ];
  const dir = t.testdir({
    "graph.informational.json": JSON.stringify(graph),
    "metadata.json": JSON.stringify(scans),
  });
  const graphPath = join(dir, "graph.informational.json");
  const modified = new Date("2026-12-05T14:30:12.345Z");
  utimesSync(graphPath, modified, modified);
  const client = await serve(t, graphPath);

  const { text } = await callText(client, "list_graphs");
  t.same(JSON.parse(text), {
    graphs: [
      {
        id: "default-20261205143012",
        environment: "default",
        startedAt: "2026-12-05T14:30:12.000Z",
        completedAt: "2026-12-05T14:30:12.000Z",
        scans,
      },
    ],
  });

  const byId = await callText(client, "search_infrastructure", {
    graph: "default-20261205143012",
    name: "api",
  });
  t.match(byId.text, /arn:a/);
  const stale = await callText(client, "search_infrastructure", {
    graph: "default-20261101000000",
  });
  t.ok(stale.isError, "an id for another version of the file is not found");
});

test("mcp serves a new graph written to the file without restarting", async (t) => {
  const dir = t.testdir({ "graph.informational.json": JSON.stringify(graph) });
  const graphPath = join(dir, "graph.informational.json");
  const before = new Date("2026-12-05T14:30:12Z");
  utimesSync(graphPath, before, before);
  const client = await serve(t, graphPath);

  t.notMatch((await callText(client, "search_infrastructure")).text, /arn:c/);

  writeFileSync(
    graphPath,
    JSON.stringify({
      ...graph,
      nodes: [...graph.nodes, node("arn:c", "queue")],
    }),
  );
  const after = new Date("2026-12-06T09:00:00Z");
  utimesSync(graphPath, after, after);
  t.match(
    (await callText(client, "list_graphs")).text,
    /default-20261206090000/,
  );
  t.match((await callText(client, "search_infrastructure")).text, /arn:c/);

  rmSync(graphPath);
  t.match((await callText(client, "list_graphs")).text, /no graphs yet/);
  const missing = await callText(client, "search_infrastructure");
  t.ok(missing.isError, "a deleted file leaves nothing to query");
});

test("mcp exits with status 1 and a message on stderr for a bad graph file", async (t) => {
  const dir = t.testdir({ "not-a-graph.json": JSON.stringify({ nodes: [] }) });
  const cases = [
    { file: join(dir, "missing.json"), message: /Could not read/ },
    {
      file: join(dir, "not-a-graph.json"),
      message: /not an informational graph/,
    },
  ];

  for (const { file, message } of cases) {
    const run = spawnSync(process.execPath, [CLI, "mcp", "-i", file], {
      encoding: "utf8",
    });
    t.equal(run.status, 1, `${file}: exit status`);
    t.match(run.stderr, message, `${file}: message`);
    t.equal(run.stdout, "", `${file}: nothing on stdout`);
  }
});
