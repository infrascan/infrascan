import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "tap";

// Runs the built CLI: build the package before testing.
const CLI = join(process.cwd(), "dist", "index.mjs");

function snapshot(id: string, label: string) {
  return {
    [id]: {
      "snapshot.json": JSON.stringify({
        id,
        environment: "prod",
        startedAt: "2026-12-05T14:30:12Z",
        completedAt: "2026-12-05T14:41:57Z",
        scans: [],
      }),
      "graph.json": JSON.stringify([{ data: { id: label, label } }]),
    },
  };
}

test("--env renders the environment's newest committed snapshot", async (t) => {
  const home = t.testdir({
    ".infrascan": {
      store: {
        "store.json": JSON.stringify({ version: 1 }),
        prod: {
          snapshots: {
            ...snapshot("prod-20261204110000", "older-graph"),
            ...snapshot("prod-20261205143012", "newest-graph"),
            // Newer, but claimed by a scan that never committed.
            "prod-20261206000000": {},
          },
        },
      },
    },
  });
  const output = join(home, "page.html");
  const result = spawnSync(
    process.execPath,
    [CLI, "render", "--env", "prod", "-o", output],
    {
      encoding: "utf8",
      // The default store is under the home directory.
      env: { ...process.env, HOME: home, USERPROFILE: home },
    },
  );

  t.equal(result.status, 0, result.stderr);
  const page = readFileSync(output, "utf8");
  t.match(page, /newest-graph/);
  t.notMatch(page, /older-graph/);
});
