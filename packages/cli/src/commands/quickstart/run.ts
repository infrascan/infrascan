import { createWriteStream, mkdirSync, mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join, relative, resolve } from "path";
import buildFsConnector from "@infrascan/fs-connector";
import Infrascan from "@infrascan/sdk";
import { serializeGraph as serializeVisualGraph } from "@infrascan/cytoscape-serializer";
import { serializeGraph as serializeInformationalGraph } from "@infrascan/informational-serializer";
import {
  describeCredentialSource,
  resolveCredentialProvider,
} from "../../credentials";
import {
  ProgressLine,
  createStreamLogger,
  formatDuration,
} from "../../progress";
import {
  GRAPH_FILE,
  INFORMATIONAL_GRAPH_FILE,
  writeGraphOutput,
  writeScanMetadata,
} from "../../state";
import { Account, ROLE_SESSION_NAME } from "./account";
import { errorMessage } from "./errors";
import createScanProgressRenderer from "./scan-progress";

const LOG_FILE = "quickstart.log";

function displayPath(path: string): string {
  const relativePath = relative(process.cwd(), path);
  return relativePath.startsWith("..") ? path : `./${relativePath}`;
}

/**
 * Scans the account, then builds the visual and informational graphs from the result.
 * Failures are reported on the terminal and in the log file, and set a non-zero exit code.
 *
 * The raw scan state is only needed to build the graphs, so it always goes to a new temporary directory.
 * Only the graph files are written to `graphDirectory`.
 */
export default async function scanAndGraph(
  infrascanClient: Infrascan,
  account: Account,
  graphDirectoryOption: string,
): Promise<void> {
  const { credentialSource, defaultRegion, regions } = account;
  const stateDirectory = mkdtempSync(join(tmpdir(), "infrascan-quickstart-"));
  const graphDirectory = resolve(graphDirectoryOption);
  mkdirSync(graphDirectory, { recursive: true });
  const logPath = join(stateDirectory, LOG_FILE);
  const logStream = createWriteStream(logPath, { flags: "w" });

  const progress = new ProgressLine();
  progress.log(
    `Using ${describeCredentialSource(
      credentialSource,
    )} · regions: ${regions.join(", ")}`,
  );

  // Everything the SDK and scanners log goes to the log file rather than the terminal.
  const logger = createStreamLogger(logStream);
  const renderScanProgress = createScanProgressRenderer(progress);
  const startedAt = Date.now();
  try {
    progress.update("Connecting to AWS…");
    const connector = buildFsConnector(stateDirectory, {
      createTargetDirectory: true,
    });
    const scanMetadata = await infrascanClient.performScan(
      resolveCredentialProvider(credentialSource, ROLE_SESSION_NAME),
      connector,
      {
        regions,
        defaultRegion,
        logger,
        onProgress: (event) => {
          if (event.type === "regions-resolved") {
            const skipped = regions.filter(
              (region) => !event.regions.includes(region),
            );
            if (skipped.length > 0) {
              progress.log(
                `  ⚠ Skipping unknown region(s): ${skipped.join(", ")}`,
              );
            }
          }
          renderScanProgress(event);
        },
      },
    );
    writeScanMetadata(stateDirectory, [scanMetadata]);
    progress.succeed(
      `Scanned ${scanMetadata.regions.length} region(s) in ${formatDuration(
        Date.now() - startedAt,
      )}`,
    );

    progress.update("Building graph…");
    const graphs = await infrascanClient.generateGraph(
      scanMetadata,
      connector,
      (graph) => ({
        visual: serializeVisualGraph(graph),
        informational: serializeInformationalGraph(graph),
      }),
      { logger },
    );
    const visualPath = writeGraphOutput(
      graphDirectory,
      graphs.visual,
      GRAPH_FILE,
    );
    const informationalPath = writeGraphOutput(
      graphDirectory,
      graphs.informational,
      INFORMATIONAL_GRAPH_FILE,
    );
    progress.succeed(
      `Built graph with ${graphs.informational.nodes.length} nodes and ${graphs.informational.edges.length} edges`,
    );

    progress.log("");
    progress.log(`  Visual graph:        ${displayPath(visualPath)}`);
    progress.log(`  Informational graph: ${displayPath(informationalPath)}`);
    progress.log(`  Scan state:          ${displayPath(stateDirectory)}`);
    progress.log(`  Scan log:            ${displayPath(logPath)}`);
    progress.log("");
    progress.log(
      `View it with: infrascan render --input ${displayPath(
        visualPath,
      )} --browser`,
    );
  } catch (err) {
    logStream.write(
      `${new Date().toISOString()} ERROR ${
        err instanceof Error ? err.stack : String(err)
      }\n`,
    );
    progress.fail(`Quickstart failed: ${errorMessage(err)}`);
    progress.log(`  See ${displayPath(logPath)} for details.`);
    process.exitCode = 1;
  } finally {
    progress.stop();
    await new Promise<void>((done) => {
      logStream.end(done);
    });
  }
}
