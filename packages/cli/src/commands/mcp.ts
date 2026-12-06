import {
  CommandLineAction,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createInfrascanMcpServer } from "@infrascan/mcp-tools";
import { createFileGraphStore, readInformationalGraph } from "../file-store";
import { INFORMATIONAL_GRAPH_FILE } from "../state";

export default class McpCmd extends CommandLineAction {
  #graphPath: CommandLineStringParameter;

  public constructor() {
    super({
      actionName: "mcp",
      summary: "Serves your Infrascan graph to AI assistants over MCP",
      documentation:
        "Starts a Model Context Protocol server over stdio, which lets an AI assistant query an informational graph: find resources, walk their relationships and inspect VPC networking. Run it from an MCP client's config rather than by hand. The graph file is read again whenever it changes, so a new scan written to the same path is served without restarting the server.",
    });
  }

  protected onDefineParameters(): void {
    this.#graphPath = this.defineStringParameter({
      parameterLongName: "--input",
      parameterShortName: "-i",
      argumentName: "PATH_TO_GRAPH",
      description:
        "The informational graph to serve, as written by quickstart or by graph --serializer informational.",
      defaultValue: `./${INFORMATIONAL_GRAPH_FILE}`,
    });
  }

  protected async onExecute(): Promise<void> {
    const graphPath = this.#graphPath.value as string;
    // Check the graph before serving it, so a wrong path fails at startup with
    // a message naming the file. The command line parser prints a thrown error
    // to stderr and exits with status 1.
    await readInformationalGraph(graphPath);
    // stdout carries the protocol from here on: nothing else may print to it.
    const server = createInfrascanMcpServer(createFileGraphStore(graphPath));
    await server.connect(new StdioServerTransport());
  }
}
