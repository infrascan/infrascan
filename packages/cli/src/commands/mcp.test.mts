import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, type Test } from "tap";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { ClientCapabilities } from "@modelcontextprotocol/sdk/types.js";

// Runs the built CLI, as an MCP client would: build the package before testing.
const CLI = join(process.cwd(), "dist", "index.mjs");

function node(id: string, name: string) {
  return {
    $graph: { id, label: name, nodeType: "generic", nodeClass: "visual" },
    resource: { id, name, category: "compute" },
    tenant: { provider: "aws", tenantId: "123456789012" },
  };
}

const scans = [
  {
    account: "123456789012",
    regions: ["eu-west-1"],
    defaultRegion: "eu-west-1",
  },
];

/** A committed snapshot, as testdir fixture entries under its environment. */
function snapshot(id: string, environment: string, names: string[]) {
  return {
    [id]: {
      "snapshot.json": JSON.stringify({
        id,
        environment,
        startedAt: "2026-12-05T14:30:12Z",
        completedAt: "2026-12-05T14:41:57Z",
        scans,
      }),
      "graph.json": "[]",
      "graph.informational.json": JSON.stringify({
        nodes: names.map((name) => node(`arn:${name}`, name)),
        edges: [],
      }),
    },
  };
}

const storeFixture = {
  "store.json": JSON.stringify({ version: 1 }),
  prod: {
    snapshots: snapshot("prod-20261205143012", "prod", ["api", "worker"]),
  },
  "staging-eu": {
    snapshots: snapshot("staging-eu-20261204110000", "staging-eu", ["api"]),
  },
};

/** What a client that draws MCP Apps advertises at initialize. */
const DRAWS_APPS: ClientCapabilities = {
  extensions: {
    "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] },
  },
};

async function serve(
  t: Test,
  args: string[],
  env: NodeJS.ProcessEnv = {},
  capabilities: ClientCapabilities = {},
) {
  const client = new Client(
    { name: "test-client", version: "1.0.0" },
    { capabilities },
  );
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [CLI, "mcp", ...args],
      env: { ...process.env, ...env } as Record<string, string>,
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

function run(args: string[], env: NodeJS.ProcessEnv = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

test("mcp serves the store given with --store", async (t) => {
  const store = t.testdir(storeFixture);
  const client = await serve(t, ["--store", store]);

  const listed = await callText(client, "list_graphs");
  const { graphs } = JSON.parse(listed.text);
  t.same(
    graphs.map((ref: { id: string }) => ref.id),
    ["prod-20261205143012", "staging-eu-20261204110000"],
  );
  t.same(graphs[0].scans, scans);

  const prod = await callText(client, "search_infrastructure", {
    graph: { type: "snapshot", id: "prod-20261205143012" },
    name: "worker",
  });
  t.match(prod.text, /arn:worker/);
  const unnamed = await callText(client, "search_infrastructure");
  t.ok(unnamed.isError, "the model must name a graph");
  t.match(unnamed.text, /Input validation error.*graph/);
});

test("mcp serves the default store, and scans written after startup", async (t) => {
  const home = t.testdir({});
  const client = await serve(t, [], { HOME: home, USERPROFILE: home });

  const empty = await callText(client, "list_graphs");
  t.match(
    empty.text,
    /no graphs yet/,
    "a missing default store is an empty store",
  );

  const root = join(home, ".infrascan", "store");
  mkdirSync(join(root, "prod", "snapshots", "prod-20261205143012"), {
    recursive: true,
  });
  writeFileSync(join(root, "store.json"), JSON.stringify({ version: 1 }));
  const [[id, files]] = Object.entries(
    snapshot("prod-20261205143012", "prod", ["queue"]),
  );
  for (const [file, content] of Object.entries(files)) {
    writeFileSync(join(root, "prod", "snapshots", id, file), content);
  }

  const written = await callText(client, "list_graphs");
  t.match(written.text, /prod-20261205143012/);
  const searched = await callText(client, "search_infrastructure", {
    graph: { type: "snapshot", id: "prod-20261205143012" },
  });
  t.match(searched.text, /arn:queue/, "a scan written after startup is served");
});

test("mcp serves the views in an environment's views.json", async (t) => {
  const store = t.testdir(storeFixture);
  const viewsFile = join(store, "prod", "views.json");
  /** Writes the view quiet, at a version, collapsing what its glob matches. */
  const writeViews = (version: number, glob: string) =>
    writeFileSync(
      viewsFile,
      JSON.stringify({
        views: [
          {
            name: "quiet",
            description: "prod with its services collapsed",
            version,
            translations: [
              {
                type: "reduce",
                rule: { id: "services", service: "compute", glob },
              },
            ],
          },
        ],
      }),
    );
  writeViews(1, "arn:*");
  const client = await serve(t, ["--store", store]);

  const viewOf = async () => {
    const { graphs } = JSON.parse(
      (await callText(client, "list_graphs")).text,
    ) as { graphs: { id: string; view?: { name: string } }[] };
    return graphs.find((graph) => graph.view != null);
  };
  const idsIn = async (graph: Record<string, string>) =>
    (
      JSON.parse(
        (await callText(client, "search_infrastructure", { graph })).text,
      ) as {
        items: { id: string }[];
      }
    ).items.map((item) => item.id);

  const view = await viewOf();
  t.match(view, {
    id: "prod-20261205143012~quiet@v1",
    view: { name: "quiet", version: 1 },
  });
  const quiet = { type: "view", environment: "prod", name: "quiet" };
  t.same(await idsIn(quiet), ["services"], "the view collapses the snapshot");
  t.same(await idsIn({ type: "pinned_view", id: view!.id }), ["services"]);
  t.same(await idsIn({ type: "snapshot", id: "prod-20261205143012" }), [
    "arn:api",
    "arn:worker",
  ]);

  const preview = JSON.parse(
    (
      await callText(client, "preview_view", {
        environment: "prod",
        view: "quiet",
      })
    ).text,
  ) as { nodes: { before: number; after: number } };
  t.same(preview.nodes, { before: 2, after: 1 }, "preview_view reads it too");

  writeViews(2, "arn:api");
  const changed = await viewOf();
  t.equal(
    changed?.id,
    "prod-20261205143012~quiet@v2",
    "a new version is served without a restart",
  );
  t.same(
    await idsIn(quiet),
    ["arn:api", "arn:worker"],
    "read by name, the view follows its new version",
  );

  const saved = await callText(client, "overwrite_view", {
    environment: "prod",
    name: "quiet",
    description: "prod with every service collapsed",
    translations: [
      {
        type: "reduce",
        rule: { id: "services", service: "compute", glob: "arn:*" },
      },
    ],
  });
  t.match(JSON.parse(saved.text), {
    graph: { type: "view", environment: "prod", name: "quiet" },
    pinned: { type: "pinned_view", id: "prod-20261205143012~quiet@v3" },
  });
  t.equal((await viewOf())?.id, "prod-20261205143012~quiet@v3");
  const file = JSON.parse(readFileSync(viewsFile, "utf8")) as {
    views: { description: string; version: number; lastRendered?: unknown }[];
  };
  t.match(
    file.views,
    [
      {
        description: "prod with every service collapsed",
        version: 3,
        lastRendered: { version: 3, snapshot: "prod-20261205143012" },
      },
    ],
    "overwrite_view replaces the view in views.json, and records its snapshot",
  );

  writeFileSync(viewsFile, JSON.stringify({ views: [{ name: "Bad" }] }));
  const invalid = await callText(client, "list_graphs");
  t.equal(invalid.isError, true);
  t.match(invalid.text, /views\.json is invalid/, "the model sees what to fix");
});

test("mcp draws graphs in the conversation with the view app", async (t) => {
  const store = t.testdir(storeFixture);
  const client = await serve(t, ["--store", store], {}, DRAWS_APPS);

  const { tools } = await client.listTools();
  const show = tools.find((tool) => tool.name === "show_view");
  const uri = (show?._meta as { ui?: { resourceUri?: string } } | undefined)?.ui
    ?.resourceUri;
  t.equal(uri, "ui://infrascan/view.html");

  const { contents } = await client.readResource({ uri: uri as string });
  const page = contents[0] as { mimeType?: string; text?: string };
  t.equal(page.mimeType, "text/html;profile=mcp-app");
  t.match(page.text, /^<!doctype html>/, "the built page is served");
  t.notMatch(
    page.text,
    /<script[^>]+src=|<link[^>]+href=/,
    "the page loads nothing else",
  );

  const shown = await callText(client, "show_view", { environment: "prod" });
  t.match(JSON.parse(shown.text), {
    snapshot: "prod-20261205143012",
    nodes: { before: 2, after: 2 },
  });
  const loaded = await callText(client, "load_view_graph", {
    environment: "prod",
    translations: [{ type: "remove", nodes: ["arn:api"] }],
  });
  t.same(
    JSON.parse(loaded.text).graph.nodes.map(({ id }: { id: string }) => id),
    ["arn:worker"],
  );
});

test("mcp offers no view app to a client that does not draw MCP Apps", async (t) => {
  const store = t.testdir(storeFixture);
  const client = await serve(t, ["--store", store]);

  const { tools } = await client.listTools();
  const names = tools.map((tool) => tool.name);
  t.notOk(names.includes("show_view"));
  t.notOk(names.includes("load_view_graph"));
  t.ok(names.includes("preview_view"), "views are still served");
  t.notMatch(client.getInstructions(), "show_view");
});

test("mcp exits with status 1 and a message on stderr for a bad store", async (t) => {
  const dir = t.testdir({
    home: { "notes.txt": "" },
    newer: { "store.json": JSON.stringify({ version: 99 }) },
  });
  const cases = [
    { store: join(dir, "missing"), message: /There is no store at/ },
    { store: join(dir, "home"), message: /is not an Infrascan store/ },
    { store: join(dir, "newer"), message: /Upgrade Infrascan/ },
  ];

  for (const { store, message } of cases) {
    const result = run(["mcp", "--store", store]);
    t.equal(result.status, 1, `${store}: exit status`);
    t.match(result.stderr, message, `${store}: message`);
    t.equal(result.stdout, "", `${store}: nothing on stdout`);
  }
});

test("mcp no longer takes --input", async (t) => {
  const result = run(["mcp", "--input", "graph.informational.json"]);
  t.not(result.status, 0);
});
