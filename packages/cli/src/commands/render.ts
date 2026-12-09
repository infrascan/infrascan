import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CommandLineAction,
  CommandLineStringParameter,
  CommandLineFlagParameter,
} from "@rushstack/ts-command-line";
import { renderFile } from "ejs";
import open from "open";

import type { CytoscapeGraph } from "@infrascan/cytoscape-serializer";
import {
  DEFAULT_STORE,
  DEFAULT_STORE_LABEL,
  LocalStore,
} from "../store/local-store";
import { shellQuote } from "./quickstart/next-steps";

const DEFAULT_GRAPH_PATH = "./state/graph.json";

export default class RenderCmd extends CommandLineAction {
  #graphPath: CommandLineStringParameter;

  #environment: CommandLineStringParameter;

  #store: CommandLineStringParameter;

  #outputPath: CommandLineStringParameter;

  #launchBrowser: CommandLineFlagParameter;

  public constructor() {
    super({
      actionName: "render",
      summary: "Render a graph as a web page",
      documentation: [
        "Render a visual graph as a static web page.",
        "With --env, render the newest snapshot of a saved environment.",
        'Without --env, render the graph file in --input, written by "infrascan graph" with the visual serializer.',
        "Examples:\n  infrascan render --env prod --browser\n  infrascan render -i ./state/graph.json -o graph.html",
      ].join("\n\n"),
    });
  }

  protected onDefineParameters(): void {
    this.#graphPath = this.defineStringParameter({
      parameterLongName: "--input",
      parameterShortName: "-i",
      argumentName: "PATH_TO_GRAPH",
      description: `Graph file to render. Default: ${DEFAULT_GRAPH_PATH}. Not with --env.`,
    });
    this.#environment = this.defineStringParameter({
      parameterLongName: "--env",
      argumentName: "ENVIRONMENT",
      description: "Saved environment to render, e.g. prod.",
    });
    this.#store = this.defineStringParameter({
      parameterLongName: "--store",
      argumentName: "PATH_TO_STORE",
      description: `Store to use with --env. Default: ${DEFAULT_STORE_LABEL}.`,
    });
    this.#outputPath = this.defineStringParameter({
      parameterLongName: "--output",
      parameterShortName: "-o",
      argumentName: "OUTPUT_PATH_FOR_WEBPAGE",
      description:
        "File or directory to write the page to. Default: a new temp directory.",
    });
    this.#launchBrowser = this.defineFlagParameter({
      parameterLongName: "--browser",
      description: "Open the page in your default browser.",
    });
  }

  protected async onExecute(): Promise<void> {
    let graph: CytoscapeGraph[];
    if (this.#environment.value != null) {
      graph = await this.readEnvironmentGraph(this.#environment.value);
    } else {
      if (this.#store.value != null) {
        throw new Error(
          "--store needs --env: without it, the graph is read from --input.",
        );
      }
      const graphText = this.readGraphData();
      if (graphText == null) {
        process.exit(1);
      }
      graph = JSON.parse(graphText) as CytoscapeGraph[];
    }

    // prepare page
    const populatedGraphView = await renderFile(
      resolve(
        dirname(fileURLToPath(import.meta.url)),
        "templates",
        "index.html.ejs",
      ),
      {
        graphData: JSON.stringify(graph),
      },
    );

    // save page
    let output =
      this.#outputPath.value != null
        ? this.#outputPath.value
        : mkdtempSync(`${tmpdir()}${sep}infrascan-generated-`);
    const isHtmlFile = output.endsWith(".html");
    if (!isHtmlFile) {
      output = `${output}${sep}index.html`;
    }
    writeFileSync(output, populatedGraphView);
    console.log(`Graph view written to ${output}`);

    // launch browser
    if (this.#launchBrowser.value) {
      await open(output, { wait: false });
    }
  }

  /**
   * The visual graph of the environment's newest snapshot. Errors are thrown,
   * and the command line parser prints them and exits with status 1.
   */
  private async readEnvironmentGraph(
    environment: string,
  ): Promise<CytoscapeGraph[]> {
    if (this.#graphPath.value != null) {
      throw new Error(
        "--env can't be combined with --input: the graph is read from the store.",
      );
    }
    const explicitStore = this.#store.value;
    const store = new LocalStore(explicitStore ?? DEFAULT_STORE);
    // A missing --store path is a typo, so name it rather than report that
    // the environment is missing from it.
    if (explicitStore != null) {
      const state = await store.check();
      if (state === "missing") {
        throw new Error(`There is no store at ${store.root}.`);
      }
    }

    const ref = await store.latestSnapshot(environment);
    if (ref == null) {
      const file = await store.readEnvironment(environment);
      if (file == null) {
        throw new Error(
          `There is no environment ${environment} in ${store.root}.`,
        );
      }
      const storeArgs = explicitStore != null ? ["--store", store.root] : [];
      throw new Error(
        `The environment ${environment} has no snapshots yet. Scan it with: infrascan ${[
          "scan",
          "--env",
          environment,
          ...storeArgs,
        ]
          .map((arg) => shellQuote(arg))
          .join(" ")}`,
      );
    }

    const graph = await store.getVisualGraph(ref.id);
    if (graph == null) {
      // Deleted between listing and reading it.
      throw new Error(`Snapshot ${ref.id} is no longer in ${store.root}.`);
    }
    console.log(
      `Rendering snapshot ${ref.id} of ${environment}, scanned at ${ref.completedAt}.`,
    );
    return graph;
  }

  private readGraphData(): string | null {
    const graphPath = this.#graphPath.value ?? DEFAULT_GRAPH_PATH;
    try {
      return readFileSync(graphPath, "utf8");
    } catch (err: unknown) {
      const errMessage =
        err instanceof Error && "message" in err
          ? err.message
          : "unknown error occurred";
      console.error(
        `Failed to read graph data from: ${graphPath}. ${errMessage}`,
      );
      return null;
    }
  }
}
