import {
  CommandLineAction,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createInfrascanMcpServer } from "@infrascan/mcp-tools";
import { DEFAULT_STORE_LABEL } from "../store/local-store";
import { defineStoreParameter, openStore } from "./store-option";

export default class McpCmd extends CommandLineAction {
  #store: CommandLineStringParameter;

  public constructor() {
    super({
      actionName: "mcp",
      summary: "Serve your graphs to AI assistants over MCP",
      documentation: [
        "Start a Model Context Protocol server on stdio. AI assistants use it to list your graphs, find resources, follow their relationships and inspect VPC networking.",
        "Run it from an MCP client's config, not by hand. New scans are served without a restart.",
        "Views show an environment's latest snapshot with noise removed, such as similar resources collapsed. Describe the view you want and the assistant writes it, into views.json in the environment's folder in the store. Changes to it are served without a restart.",
        'Example client config:\n  { "command": "npx", "args": ["-y", "@infrascan/cli", "mcp"] }',
      ].join("\n\n"),
    });
  }

  protected onDefineParameters(): void {
    this.#store = defineStoreParameter(
      this,
      `Store to serve. Default: ${DEFAULT_STORE_LABEL}. Must exist if given.`,
    );
  }

  protected async onExecute(): Promise<void> {
    // Check the store before serving it, so a wrong path fails at startup with
    // a message naming it, which the command line parser prints to stderr.
    const store = await openStore(this.#store);
    // stdout carries the protocol from here on: nothing else may print to it.
    const server = createInfrascanMcpServer(store, {
      views: {
        read: (environment) => store.readViews(environment),
        write: (environment, views) => store.writeViews(environment, views),
      },
    });
    await server.connect(new StdioServerTransport());
  }
}
