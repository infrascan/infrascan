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
      summary: "Serves your Infrascan graphs to AI assistants over MCP",
      documentation:
        "Starts a Model Context Protocol server over stdio, which lets an AI assistant query the graphs in your store: list them, find resources, walk their relationships and inspect VPC networking. Run it from an MCP client's config rather than by hand. " +
        `It serves the store at ${DEFAULT_STORE_LABEL} unless --store names another. Each call reads the store, so new scans are served without restarting the server.`,
    });
  }

  protected onDefineParameters(): void {
    this.#store = defineStoreParameter(
      this,
      `The store to serve, when it is not the default ${DEFAULT_STORE_LABEL}. It must already exist.`,
    );
  }

  protected async onExecute(): Promise<void> {
    // Check the store before serving it, so a wrong path fails at startup with
    // a message naming it, which the command line parser prints to stderr.
    const store = await openStore(this.#store);
    // stdout carries the protocol from here on: nothing else may print to it.
    const server = createInfrascanMcpServer(store);
    await server.connect(new StdioServerTransport());
  }
}
