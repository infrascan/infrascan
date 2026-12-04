import { test } from "tap";
import { displayPath, formatNextSteps, shellQuote } from "./next-steps";

test("formatNextSteps suggests render, mcp and wiring it into Claude", async (t) => {
  const lines = formatNextSteps({
    visualPath: "/work/graph.json",
    informationalPath: "/work/graph.informational.json",
    cwd: "/work",
    platform: "linux",
  });
  const output = lines.join("\n");

  t.match(output, "infrascan render --input ./graph.json --browser");
  t.match(
    output,
    "infrascan mcp --input /work/graph.informational.json",
    "the mcp command uses the absolute path, as MCP clients start it elsewhere",
  );
  t.match(
    output,
    "claude mcp add infrascan -- npx -y @infrascan/cli mcp --input /work/graph.informational.json",
  );

  // The Claude Desktop snippet is valid JSON once its indentation is removed.
  const start = lines.findIndex((line) => line.trim() === "{");
  const end = lines.findIndex((line, i) => i > start && line === "    }");
  const config = JSON.parse(lines.slice(start, end + 1).join("\n"));
  t.same(config, {
    mcpServers: {
      infrascan: {
        command: "npx",
        args: [
          "-y",
          "@infrascan/cli",
          "mcp",
          "--input",
          "/work/graph.informational.json",
        ],
      },
    },
  });
});

test("formatNextSteps quotes paths that need it", async (t) => {
  const output = formatNextSteps({
    visualPath: "/My Graphs/graph.json",
    informationalPath: "/My Graphs/graph.informational.json",
    cwd: "/work",
    platform: "linux",
  }).join("\n");

  t.match(output, "infrascan render --input '/My Graphs/graph.json' --browser");
  t.match(
    output,
    "-- npx -y @infrascan/cli mcp --input '/My Graphs/graph.informational.json'",
  );
  t.match(output, '"/My Graphs/graph.informational.json"');
});

test("shellQuote", async (t) => {
  t.equal(shellQuote("/a/b-c_d.json", "linux"), "/a/b-c_d.json");
  t.equal(shellQuote("@infrascan/cli", "linux"), "@infrascan/cli");
  t.equal(shellQuote("it's here", "linux"), `'it'\\''s here'`);
  t.equal(
    shellQuote("C:\\My Graphs\\g.json", "win32"),
    '"C:\\My Graphs\\g.json"',
  );
  t.equal(shellQuote("C:\\graphs\\g.json", "win32"), "C:\\graphs\\g.json");
});

test("displayPath", async (t) => {
  t.equal(displayPath("/work/out/graph.json", "/work"), "./out/graph.json");
  t.equal(
    displayPath("/elsewhere/graph.json", "/work"),
    "/elsewhere/graph.json",
  );
});
