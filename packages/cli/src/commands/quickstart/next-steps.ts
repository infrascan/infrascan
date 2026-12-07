import { relative } from "path";

const MCP_SERVER_NAME = "infrascan";
const MCP_PACKAGE_ARGS = ["-y", "@infrascan/cli"];

export interface NextStepsOptions {
  /**
   * Absolute path to the visual (cytoscape) graph.
   */
  visualPath: string;
  /**
   * The environment the snapshot was saved into.
   */
  environment: string;
  /**
   * Absolute path to the store, when it isn't the default one.
   */
  store?: string;
  /**
   * Directory relative paths are shown from. Defaults to the working directory.
   */
  cwd?: string;
  /**
   * Platform whose shell the commands are quoted for. Defaults to the current platform.
   */
  platform?: NodeJS.Platform;
}

/**
 * Shows a path relative to `cwd` when it's inside it, and as given otherwise.
 */
export function displayPath(path: string, cwd = process.cwd()): string {
  const relativePath = relative(cwd, path);
  return relativePath.startsWith("..") ? path : `./${relativePath}`;
}

/**
 * Quotes an argument for pasting into a shell, leaving plain arguments as they are.
 */
export function shellQuote(
  arg: string,
  platform: NodeJS.Platform = process.platform,
): string {
  if (/^[\w@%+=:,./\\-]+$/.test(arg)) {
    return arg;
  }
  if (platform === "win32") {
    return `"${arg.replace(/"/g, '""')}"`;
  }
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

/**
 * The lines printed at the end of a successful quickstart: how to view the graph, how to serve the store over MCP, how
 * to add that server to Claude, and how to scan the environment again.
 *
 * MCP clients start the server from their own working directory, so a store given with --store is passed as an
 * absolute path.
 */
export function formatNextSteps({
  visualPath,
  environment,
  store,
  cwd = process.cwd(),
  platform = process.platform,
}: NextStepsOptions): string[] {
  const quote = (arg: string) => shellQuote(arg, platform);
  const storeArgs = store != null ? ["--store", store] : [];
  const mcpArgs = ["mcp", ...storeArgs];
  const claudeDesktopConfig = JSON.stringify(
    {
      mcpServers: {
        [MCP_SERVER_NAME]: {
          command: "npx",
          args: [...MCP_PACKAGE_ARGS, ...mcpArgs],
        },
      },
    },
    null,
    2,
  );

  return [
    "Next steps:",
    "",
    "  View the graph in your browser:",
    `    infrascan render --input ${quote(
      displayPath(visualPath, cwd),
    )} --browser`,
    "",
    "  Let an AI assistant query your graphs over MCP:",
    `    infrascan ${mcpArgs.map(quote).join(" ")}`,
    "",
    "  The mcp command serves the store over stdio, so your MCP client starts it for you.",
    "  To add it to Claude Code, run:",
    `    claude mcp add ${MCP_SERVER_NAME} -- npx ${[
      ...MCP_PACKAGE_ARGS,
      ...mcpArgs,
    ]
      .map(quote)
      .join(" ")}`,
    "  To add it to Claude Desktop, merge this into claude_desktop_config.json and restart the app:",
    ...claudeDesktopConfig.split("\n").map((line) => `    ${line}`),
    "  The server reads the store on every call, so new scans are served without restarting it.",
    "",
    "  Scan this environment again:",
    `    infrascan ${["scan", "--env", environment, ...storeArgs]
      .map(quote)
      .join(" ")}`,
  ];
}
