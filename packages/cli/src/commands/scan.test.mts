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

test("scan --env refuses bad combinations and unknown environments", async (t) => {
  // A store where prod has snapshots but no environment.json, as if it was never set up by quickstart
  const store = t.testdir({
    "store.json": JSON.stringify({ version: 1 }),
    prod: { snapshots: {} },
  });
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
