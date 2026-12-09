import {
  CommandLineAction,
  CommandLineChoiceParameter,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import buildFsConnector from "@infrascan/fs-connector";
import Infrascan from "@infrascan/sdk";
import { serializeGraph as serializeVisualGraph } from "@infrascan/cytoscape-serializer";
import { serializeGraph as serializeInformationalGraph } from "@infrascan/informational-serializer";
import {
  GRAPH_FILE,
  INFORMATIONAL_GRAPH_FILE,
  readScanMetadata,
  writeGraphOutput,
} from "../state";

const DEFAULT_STATE_DIRECTORY = "./state";

export default class GraphCmd extends CommandLineAction {
  private _outputDirectory: CommandLineStringParameter;

  private _serializer: CommandLineChoiceParameter;

  private infrascanClient: Infrascan;

  public constructor(infrascanClient: Infrascan) {
    super({
      actionName: "graph",
      summary: "Graph the output of a scan",
      documentation:
        'Build an infrastructure graph from the output of "infrascan scan" and write it to the same directory.',
    });
    this.infrascanClient = infrascanClient;
  }

  protected onDefineParameters(): void {
    this._outputDirectory = this.defineStringParameter({
      parameterLongName: "--input",
      parameterShortName: "-i",
      argumentName: "PATH_TO_STATE",
      description: `Scan output directory, as given to scan --output. Default: ${DEFAULT_STATE_DIRECTORY}.`,
    });
    this._serializer = this.defineChoiceParameter({
      required: false,
      parameterLongName: "--serializer",
      description:
        'Graph format. "visual" (default): a Cytoscape graph for render. "informational": keeps all resource data, for other tools.',
      alternatives: ["visual", "informational"],
    });
  }

  protected async onExecute(): Promise<void> {
    const stateDirectory =
      this._outputDirectory.value ?? DEFAULT_STATE_DIRECTORY;
    const scanMetadata = readScanMetadata(stateDirectory);
    const connector = buildFsConnector(stateDirectory);

    let nServicesScanned = 0;
    this.infrascanClient.registerPlugin({
      event: "onServiceComplete",
      id: "countServicesScanner",
      handler: () => {
        nServicesScanned += 1;
      },
    });

    const informational = this._serializer.value === "informational";
    const serializeGraph = informational
      ? serializeInformationalGraph
      : serializeVisualGraph;

    const graphData = await this.infrascanClient.generateGraph<
      ReturnType<typeof serializeGraph>
    >(scanMetadata, connector, serializeGraph);
    console.log(
      `Graph Complete. Found resources in ${nServicesScanned} services.`,
    );
    const outputPath = writeGraphOutput(
      stateDirectory,
      graphData,
      informational ? INFORMATIONAL_GRAPH_FILE : GRAPH_FILE,
    );
    console.log(`Graph written to ${outputPath}`);
  }
}
