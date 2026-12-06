import t from "tap";
import { formatNextSteps } from "./next-steps";

const visualPath =
  "/home/me/.infrascan/store/prod/snapshots/prod-20261205143012/graph.json";

t.test("next steps serve the default store with no flags", async (t) => {
  const lines = formatNextSteps({
    visualPath,
    environment: "prod",
    cwd: "/work",
    platform: "linux",
  }).join("\n");
  t.match(lines, `infrascan render --input ${visualPath} --browser`);
  t.match(lines, /^ {4}infrascan mcp$/m);
  t.match(lines, "claude mcp add infrascan -- npx -y @infrascan/cli mcp\n");
  t.match(lines, '"mcp"\n');
  t.match(lines, "infrascan scan --env prod");
  t.notMatch(lines, "mcp --input");
});

t.test("next steps pass a nonstandard store to every command", async (t) => {
  const lines = formatNextSteps({
    visualPath,
    environment: "staging-eu",
    store: "/srv/infra store",
    cwd: "/work",
    platform: "linux",
  }).join("\n");
  t.match(lines, "infrascan mcp --store '/srv/infra store'");
  t.match(lines, "npx -y @infrascan/cli mcp --store '/srv/infra store'");
  t.match(lines, '"--store",\n');
  t.match(lines, "infrascan scan --env staging-eu --store '/srv/infra store'");
});
