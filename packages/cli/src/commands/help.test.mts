import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { test } from "tap";

// Runs the built CLI: build the package before testing.
const CLI = join(process.cwd(), "dist", "index.mjs");

function help(...args: string[]): string {
  const result = spawnSync(process.execPath, [CLI, ...args, "--help"], {
    encoding: "utf8",
    // Help wraps to the terminal width.
    env: { ...process.env, COLUMNS: "80" },
  });
  return result.stdout;
}

test("help keeps paragraphs and unbroken paths", async (t) => {
  const quickstart = help("quickstart");
  t.match(
    quickstart,
    /new snapshot of an\nenvironment in your store\.\n\nAccounts come from/,
  );
  t.match(
    quickstart,
    /\n  infrascan quickstart --env prod\n/,
    "examples are kept",
  );
  t.match(quickstart, /Default: ~\/\.infrascan\/store\./);
});

test("env subcommands format their help too", async (t) => {
  t.match(help("env", "rm"), /can't be undone\.\n\nIf it has snapshots/);
});
