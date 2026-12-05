import { readFileSync } from "node:fs";
import {
  CommandLineAction,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  createInfrascanMcpServer,
  StaticStateProvider,
} from "@infrascan/mcp-tools";
import type { InformationalGraph } from "@infrascan/informational-serializer";
import { INFORMATIONAL_GRAPH_FILE } from "../state";

/**
 * Reads the informational graph, throwing a message naming the file when it
 * cannot be read or is not `{ nodes, edges }`. The command line parser prints
 * a thrown error to stderr and exits with status 1.
 */
function readInformationalGraph(path: string): InformationalGraph {
  let graph: Partial<InformationalGraph> | null;
  try {
    graph = JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    throw new Error(
      `Could not read ${path}: ${err instanceof Error ? err.message : err}`,
    );
  }
  if (!Array.isArray(graph?.nodes) || !Array.isArray(graph?.edges)) {
    throw new Error(
      `${path} is not an informational graph: expected { nodes, edges }. Create one with: infrascan graph --serializer informational`,
    );
  }
  return graph as InformationalGraph;
}

export default class McpCmd extends CommandLineAction {
  #graphPath: CommandLineStringParameter;

  public constructor() {
    super({
      actionName: "mcp",
      summary: "Serves your Infrascan graph to AI assistants over MCP",
      documentation:
        "Starts a Model Context Protocol server over stdio, which lets an AI assistant query an informational graph: find resources, walk their relationships and inspect VPC networking. Run it from an MCP client's config rather than by hand.",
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
    // The graph is resolved once, from --input, and served unchanged.
    const graph = readInformationalGraph(this.#graphPath.value as string);
    const server = await createInfrascanMcpServer(
      new StaticStateProvider(graph),
    );
    // stdout carries the protocol from here on: nothing else may print to it.
    await server.connect(new StdioServerTransport());
  }
}
