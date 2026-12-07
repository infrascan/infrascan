import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "tap";

// Runs the built CLI: build the package before testing.
const CLI = join(process.cwd(), "dist", "index.mjs");

test("version prints the version from package.json", async (t) => {
  const { version } = JSON.parse(
    readFileSync(join(process.cwd(), "package.json"), "utf8"),
  ) as { version: string };
  const result = spawnSync(process.execPath, [CLI, "version"], {
    encoding: "utf8",
  });
  t.equal(result.status, 0);
  t.equal(result.stdout, `${version}\n`);
});
