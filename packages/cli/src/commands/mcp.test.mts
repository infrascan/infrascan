import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { test } from "tap";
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
