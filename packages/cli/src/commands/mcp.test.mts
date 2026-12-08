import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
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

async function serve(t: Test, args: string[], env: NodeJS.ProcessEnv = {}) {
  const client = new Client({ name: "test-client", version: "1.0.0" });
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

  const { graphs } = JSON.parse((await callText(client, "list_graphs")).text);
  t.same(
    graphs.map((ref: { id: string }) => ref.id),
    ["prod-20261205143012", "staging-eu-20261204110000"],
  );
  t.same(graphs[0].scans, scans);

  const prod = await callText(client, "search_infrastructure", {
    graph: "prod-20261205143012",
    name: "worker",
  });
  t.match(prod.text, /arn:worker/);
  const unnamed = await callText(client, "search_infrastructure");
  t.ok(unnamed.isError, "two graphs: the model must name one");
  t.match(unnamed.text, /pass one as graph/);
});

test("mcp serves the default store, and scans written after startup", async (t) => {
  const home = t.testdir({});
  const client = await serve(t, [], { HOME: home, USERPROFILE: home });

  t.match(
    (await callText(client, "list_graphs")).text,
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

  t.match((await callText(client, "list_graphs")).text, /prod-20261205143012/);
  t.match(
    (await callText(client, "search_infrastructure")).text,
    /arn:queue/,
    "the only graph is used when none is named",
  );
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

test("scan --env refuses bad combinations and unknown environments", async (t) => {
  const store = t.testdir(storeFixture);
  const cases = [
    {
      args: ["scan", "--env", "prod", "-o", "./state", "--store", store],
      message: /--env can't be combined with --config or --output/,
    },
    {
      args: ["scan", "--env", "prod", "--store", store],
      message:
        /There is no environment prod in .* infrascan quickstart --env prod/,
    },
    {
      args: ["scan", "--env", "Prod", "--store", store],
      message: /not a valid environment name/,
    },
    {
      args: ["scan", "--store", store],
      message: /--store needs --env/,
    },
  ];

  for (const { args, message } of cases) {
    const result = run(args);
    t.equal(result.status, 1, `${args.join(" ")}: exit status`);
    t.match(result.stderr, message, `${args.join(" ")}: message`);
  }
});

test("quickstart refuses to overwrite an environment before scanning", async (t) => {
  const dir = t.testdir({
    store: {
      "store.json": JSON.stringify({ version: 1 }),
      prod: {
        "environment.json": JSON.stringify({
          name: "prod",
          accounts: [{ profile: "prod-admin" }],
        }),
      },
    },
    "config.json": JSON.stringify([{ profile: "staging-admin" }]),
  });
  const args = ["quickstart", "-c", join(dir, "config.json")];
  const store = ["--store", join(dir, "store")];

  const taken = run([...args, ...store, "--env", "prod"]);
  t.equal(taken.status, 1);
  t.match(
    taken.stderr,
    /environment prod already exists .* Name another with --env/,
  );

  const invalid = run([...args, ...store, "--env", "Prod"]);
  t.equal(invalid.status, 1);
  t.match(invalid.stderr, /not a valid environment name/);

  const output = run([...args, "-o", "."]);
  t.not(output.status, 0, "quickstart no longer takes -o");
});

test("quickstart --env scans a saved environment without setting it up again", async (t) => {
  const dir = t.testdir({
    store: {
      "store.json": JSON.stringify({ version: 1 }),
      prod: {
        "environment.json": JSON.stringify({
          name: "prod",
          accounts: [{ profile: "prod-admin", regions: ["eu-west-1"] }],
        }),
      },
      empty: {
        "environment.json": JSON.stringify({ name: "empty", accounts: [] }),
      },
    },
  });
  const store = ["--store", join(dir, "store")];
  // No AWS config, so the scan fails at once, after quickstart has picked the saved accounts.
  const noAws = {
    AWS_CONFIG_FILE: join(dir, "missing"),
    AWS_SHARED_CREDENTIALS_FILE: join(dir, "missing"),
  };

  // The test runs without a terminal, so setup would refuse to prompt.
  const saved = run(["quickstart", "--env", "prod", ...store], noAws);
  t.match(saved.stdout, /Scanning environment prod with its saved accounts/);
  t.match(saved.stdout, /profile "prod-admin" · regions: eu-west-1/);
  t.notMatch(saved.stderr, /needs a terminal/);

  const regions = run(
    ["quickstart", "--env", "prod", ...store, "--region", "us-east-1"],
    noAws,
  );
  t.match(regions.stdout, /regions: us-east-1/, "--region replaces them");

  const empty = run(["quickstart", "--env", "empty", ...store]);
  t.equal(empty.status, 1);
  t.match(empty.stderr, /environment empty .* doesn't list any accounts/);

  const unsaved = run(["quickstart", "--env", "staging", ...store]);
  t.equal(unsaved.status, 1);
  t.match(unsaved.stderr, /needs a terminal/, "a new environment is set up");

  const credentials = run([
    "quickstart",
    "--env",
    "prod",
    ...store,
    "--profile",
    "staging-admin",
    "--region",
    "eu-west-1",
  ]);
  t.equal(credentials.status, 1);
  t.match(credentials.stderr, /needs a terminal/, "credential flags set up");
});
