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
      summary: "Serves your Infrascan graphs to AI assistants over MCP",
      documentation:
        "Starts a Model Context Protocol server over stdio, which lets an AI assistant query the graphs in your store: list them, find resources, walk their relationships and inspect VPC networking. Run it from an MCP client's config rather than by hand. " +
        `It serves the store at ${DEFAULT_STORE_LABEL} unless --store names another. Each call reads the store, so new scans are served without restarting the server.`,
    });
  }

  protected onDefineParameters(): void {
    this.#store = this.defineStringParameter({
      parameterLongName: "--store",
      argumentName: "PATH_TO_STORE",
      description: `The store to serve, when it is not the default ${DEFAULT_STORE_LABEL}. It must already exist.`,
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
