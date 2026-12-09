import {
  CommandLineAction,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createInfrascanMcpServer } from "@infrascan/mcp-tools";
import {
  DEFAULT_STORE,
  DEFAULT_STORE_LABEL,
  LocalStore,
} from "../store/local-store";

export default class McpCmd extends CommandLineAction {
  #store: CommandLineStringParameter;

  public constructor() {
    super({
      actionName: "mcp",
      summary: "Serve your graphs to AI assistants over MCP",
      documentation: [
        "Start a Model Context Protocol server on stdio. AI assistants use it to list your graphs, find resources, follow their relationships and inspect VPC networking.",
        "Run it from an MCP client's config, not by hand. New scans are served without a restart.",
        'Example client config:\n  { "command": "npx", "args": ["-y", "@infrascan/cli", "mcp"] }',
      ].join("\n\n"),
    });
  }

  protected onDefineParameters(): void {
    this.#store = this.defineStringParameter({
      parameterLongName: "--store",
      argumentName: "PATH_TO_STORE",
      description: `Store to serve. Default: ${DEFAULT_STORE_LABEL}. Must exist if given.`,
    });
  }

  protected async onExecute(): Promise<void> {
    const explicit = this.#store.value;
    const store = new LocalStore(explicit ?? DEFAULT_STORE);
    // Check the store before serving it, so a wrong path fails at startup with
    // a message naming it. The command line parser prints a thrown error to
    // stderr and exits with status 1. A missing default store is an empty
    // store, but a missing --store path is a typo, not an empty store.
    const state = await store.check();
    if (explicit != null && state === "missing") {
      throw new Error(`There is no store at ${store.root}.`);
    }
    // stdout carries the protocol from here on: nothing else may print to it.
    const server = createInfrascanMcpServer(store);
    await server.connect(new StdioServerTransport());
  }
}
