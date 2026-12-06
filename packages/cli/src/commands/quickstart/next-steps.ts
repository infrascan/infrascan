import { relative } from "path";

const MCP_SERVER_NAME = "infrascan";
const MCP_PACKAGE_ARGS = ["-y", "@infrascan/cli"];

export interface NextStepsOptions {
  /**
   * Absolute path to the visual (cytoscape) graph.
   */
  visualPath: string;
  /**
   * Absolute path to the informational graph.
   */
  informationalPath: string;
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
 * The lines printed at the end of a successful quickstart: how to view the graph, how to serve it over MCP, and how
 * to add that server to Claude.
 *
 * MCP clients start the server from their own working directory, so the MCP commands always use the absolute path to
 * the informational graph.
 */
export function formatNextSteps({
  visualPath,
  informationalPath,
  cwd = process.cwd(),
  platform = process.platform,
}: NextStepsOptions): string[] {
  const quote = (arg: string) => shellQuote(arg, platform);
  const mcpArgs = ["mcp", "--input", informationalPath];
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
    "  Let an AI assistant query the graph over MCP:",
    `    infrascan ${mcpArgs.map(quote).join(" ")}`,
    "",
    "  The mcp command serves the graph over stdio, so your MCP client starts it for you.",
    "  To add it to Claude Code, run:",
    `    claude mcp add ${MCP_SERVER_NAME} -- npx ${[
      ...MCP_PACKAGE_ARGS,
      ...mcpArgs,
    ]
      .map(quote)
      .join(" ")}`,
    "  To add it to Claude Desktop, merge this into claude_desktop_config.json and restart the app:",
    ...claudeDesktopConfig.split("\n").map((line) => `    ${line}`),
    "  The server reads the graph again when the file changes: a new quickstart to the same directory needs no restart.",
  ];
}
