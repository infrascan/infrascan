import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "tap";

// Runs the built CLI: build the package before testing.
const CLI = join(process.cwd(), "dist", "index.mjs");

function render(args: string[], home: string) {
  const result = spawnSync(process.execPath, [CLI, "render", ...args], {
    encoding: "utf8",
    // The default store is under the home directory.
    env: { ...process.env, HOME: home, USERPROFILE: home },
  });
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

function snapshot(id: string, environment: string, label: string) {
  return {
    [id]: {
      "snapshot.json": JSON.stringify({
        id,
        environment,
        startedAt: "2026-12-05T14:30:12Z",
        completedAt: "2026-12-05T14:41:57Z",
        scans: [],
      }),
      "graph.json": JSON.stringify([{ data: { id: label, label } }]),
      "graph.informational.json": JSON.stringify({ nodes: [], edges: [] }),
    },
  };
}

const storeFixture = {
  "store.json": JSON.stringify({ version: 1 }),
  prod: {
    "environment.json": JSON.stringify({ name: "prod", accounts: [] }),
    snapshots: {
      ...snapshot("prod-20261204110000", "prod", "older-graph"),
      ...snapshot("prod-20261205143012", "prod", "newest-graph"),
      "prod-20261206000000": {}, // claimed, never committed
    },
  },
  staging: {
    "environment.json": JSON.stringify({ name: "staging", accounts: [] }),
  },
};

test("--env renders the environment's newest snapshot", async (t) => {
  const home = t.testdir({ ".infrascan": { store: storeFixture } });
  const output = join(home, "page.html");
  const { status, stdout } = render(["--env", "prod", "-o", output], home);
  t.equal(status, 0);
  t.match(stdout, /Rendering snapshot prod-20261205143012 of prod/);
  const page = readFileSync(output, "utf8");
  t.match(page, /newest-graph/);
  t.notMatch(page, /older-graph/);
});

test("--store reads another store", async (t) => {
  const dir = t.testdir({ store: storeFixture, home: {} });
  const output = join(dir, "page.html");
  const { status } = render(
    ["--env", "prod", "--store", join(dir, "store"), "-o", output],
    join(dir, "home"),
  );
  t.equal(status, 0);
  t.match(readFileSync(output, "utf8"), /newest-graph/);
});

test("--env errors name what is missing", async (t) => {
  const dir = t.testdir({ store: storeFixture, home: {} });
  const store = join(dir, "store");
  const home = join(dir, "home");

  const missingEnv = render(["--env", "dev", "--store", store], home);
  t.equal(missingEnv.status, 1);
  t.match(missingEnv.stderr, /There is no environment dev in/);

  const noSnapshots = render(["--env", "staging", "--store", store], home);
  t.equal(noSnapshots.status, 1);
  t.match(noSnapshots.stderr, /staging has no snapshots yet/);
  t.match(noSnapshots.stderr, /infrascan scan --env staging --store/);

  const missingStore = render(
    ["--env", "prod", "--store", join(dir, "nowhere")],
    home,
  );
  t.equal(missingStore.status, 1);
  t.match(missingStore.stderr, /There is no store at/);

  const defaultStore = render(["--env", "prod"], home);
  t.equal(defaultStore.status, 1);
  t.match(defaultStore.stderr, /There is no environment prod in/);
});

test("--env and --store refuse the file flags", async (t) => {
  const home = t.testdir({});
  const withInput = render(["--env", "prod", "-i", "graph.json"], home);
  t.equal(withInput.status, 1);
  t.match(withInput.stderr, /--env can't be combined with --input/);

  const storeOnly = render(["--store", home], home);
  t.equal(storeOnly.status, 1);
  t.match(storeOnly.stderr, /--store needs --env/);
});

test("without --env, renders the --input file", async (t) => {
  const dir = t.testdir({
    "graph.json": JSON.stringify([{ data: { id: "file-graph" } }]),
  });
  const output = join(dir, "page.html");
  const { status } = render(["-i", join(dir, "graph.json"), "-o", output], dir);
  t.equal(status, 0);
  t.match(readFileSync(output, "utf8"), /file-graph/);
});
