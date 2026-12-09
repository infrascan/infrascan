import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "tap";

// Runs the built CLI: build the package before testing.
const CLI = join(process.cwd(), "dist", "index.mjs");

test("env rm deletes a non-empty environment only with --yes when it can't ask", async (t) => {
  const store = t.testdir({
    "store.json": JSON.stringify({ version: 1 }),
    prod: {
      "environment.json": JSON.stringify({ name: "prod", accounts: [] }),
      snapshots: { "prod-20261205143012": {} },
    },
    empty: {
      "environment.json": JSON.stringify({ name: "empty", accounts: [] }),
    },
  });
  // spawnSync's stdin is a pipe, not a terminal, so rm can't ask.
  const rm = (...args: string[]) =>
    spawnSync(process.execPath, [CLI, "env", "rm", ...args, "--store", store], {
      encoding: "utf8",
    });

  const refused = rm("prod");
  t.equal(refused.status, 1);
  t.match(refused.stderr, /--yes/);
  t.ok(existsSync(join(store, "prod")), "kept without --yes");

  // Options may follow the environment's name.
  const forced = rm("prod", "--yes");
  t.equal(forced.status, 0, forced.stderr);
  t.notOk(existsSync(join(store, "prod")), "deleted with --yes");

  const empty = rm("empty");
  t.equal(empty.status, 0, empty.stderr);
  t.notOk(existsSync(join(store, "empty")), "an empty one needs no --yes");
});
