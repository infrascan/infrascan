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
