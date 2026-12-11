import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { test } from "tap";

// Runs the built CLI: build the package before testing.
const CLI = join(process.cwd(), "dist", "index.mjs");

function run(args: string[], env: NodeJS.ProcessEnv = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

// Which accounts quickstart picks is covered by quickstart/environment.test.ts. Starting the CLI is slow, and runs
// alongside the other CLI tests, so this only checks how the command uses them.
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
    },
  });
  const store = ["--store", join(dir, "store")];

  // The test runs without a terminal, so setup would refuse to prompt. With no AWS config, the scan fails at once,
  // after quickstart has picked the saved accounts, and the scan state and log it keeps go into the test directory.
  const saved = run(
    ["quickstart", "--env", "prod", ...store, "--region", "us-east-1"],
    {
      AWS_CONFIG_FILE: join(dir, "missing"),
      AWS_SHARED_CREDENTIALS_FILE: join(dir, "missing"),
      TMPDIR: dir,
    },
  );
  t.match(saved.stdout, /Scanning environment prod with its saved accounts/);
  t.match(
    saved.stdout,
    /profile "prod-admin" · regions: us-east-1/,
    "--region replaces the saved regions",
  );
  t.notMatch(saved.stderr, /needs a terminal/);

  const unsaved = run(["quickstart", "--env", "staging", ...store]);
  t.equal(unsaved.status, 1);
  t.match(unsaved.stderr, /needs a terminal/, "a new environment is set up");
});

test("quickstart refuses a service parallelism below 1", async (t) => {
  const result = run(["quickstart", "--service-parallelism", "0"]);
  t.equal(result.status, 1);
  t.match(result.stderr, /--service-parallelism must be at least 1/);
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
