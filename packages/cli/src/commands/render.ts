import { mkdtempSync, writeFileSync } from "node:fs";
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

import {
  DEFAULT_STORE,
  DEFAULT_STORE_LABEL,
  LocalStore,
} from "../store/local-store";
import { shellQuote } from "./quickstart/next-steps";

export default class RenderCmd extends CommandLineAction {
  #environment: CommandLineStringParameter;

  #store: CommandLineStringParameter;

  #outputPath: CommandLineStringParameter;

  #launchBrowser: CommandLineFlagParameter;

  public constructor() {
    super({
      actionName: "render",
      summary: "Renders your Infrascan graph in your browser",
      documentation: `Renders the visual graph of an environment's newest snapshot in a static webpage. It reads the store at ${DEFAULT_STORE_LABEL} unless --store names another.`,
    });
  }

  protected onDefineParameters(): void {
    this.#environment = this.defineStringParameter({
      parameterLongName: "--env",
      argumentName: "ENVIRONMENT",
      required: true,
      description:
        "An environment in the store, e.g. prod. Renders the graph of its newest snapshot.",
    });
    this.#store = this.defineStringParameter({
      parameterLongName: "--store",
      argumentName: "PATH_TO_STORE",
      description: `The store to read the environment from. Defaults to ${DEFAULT_STORE_LABEL}.`,
    });
    this.#outputPath = this.defineStringParameter({
      parameterLongName: "--output",
      parameterShortName: "-o",
      argumentName: "OUTPUT_PATH_FOR_WEBPAGE",
      description:
        "Location to save the generated graph page to. Defaults to a temp directory.",
    });
    this.#launchBrowser = this.defineFlagParameter({
      parameterLongName: "--browser",
      description:
        "Launches the default browser to view the generated graph view.",
    });
  }

  protected async onExecute(): Promise<void> {
    // --env is required, so the parser has already refused a run without it.
    const graph = await this.readEnvironmentGraph(
      this.#environment.value as string,
    );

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
    if (!output.endsWith(".html")) {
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
  private async readEnvironmentGraph(environment: string): Promise<unknown> {
    const explicitStore = this.#store.value;
    const store = new LocalStore(explicitStore ?? DEFAULT_STORE);
    // A missing --store path is a typo, so name it rather than report that
    // the environment is missing from it.
    if (explicitStore != null && (await store.check()) === "missing") {
      throw new Error(`There is no store at ${store.root}.`);
    }

    const ref = await store.latestSnapshot(environment);
    if (ref == null) {
      if ((await store.readEnvironment(environment)) == null) {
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
}
