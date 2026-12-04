import { createWriteStream, mkdirSync, mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join, relative, resolve } from "path";
import buildFsConnector from "@infrascan/fs-connector";
import Infrascan from "@infrascan/sdk";
import type { Account } from "../../accounts";
import { describeCredentialSource } from "../../credentials";
import { scanEnvironment } from "../../pipeline";
import type { ScanEnvironmentEvent } from "../../pipeline";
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
import { ROLE_SESSION_NAME } from "./account";
import { errorMessage } from "./errors";
import createScanProgressRenderer from "./scan-progress";

const LOG_FILE = "quickstart.log";

function displayPath(path: string): string {
  const relativePath = relative(process.cwd(), path);
  return relativePath.startsWith("..") ? path : `./${relativePath}`;
}

/**
 * Renders the progress of a whole run: each account's credentials and regions, the scan itself, and the summary
 * lines once the scan and graph are done.
 */
function createRunProgressRenderer(
  progress: ProgressLine,
  accountCount: number,
) {
  const renderScanProgress = createScanProgressRenderer(progress);
  const startedAt = Date.now();
  let requestedRegions: string[] | undefined;
  return (event: ScanEnvironmentEvent) => {
    switch (event.type) {
      case "account-scan-start": {
        const { credentialSource, regions } = event.account;
        requestedRegions = regions;
        progress.log(
          `Using ${describeCredentialSource(credentialSource)} · regions: ${
            regions?.join(", ") ?? "all enabled"
          }`,
        );
        progress.update("Connecting to AWS…");
        break;
      }
      case "regions-resolved": {
        const skipped = (requestedRegions ?? []).filter(
          (region) => !event.regions.includes(region),
        );
        if (skipped.length > 0) {
          progress.log(`  ⚠ Skipping unknown region(s): ${skipped.join(", ")}`);
        }
        break;
      }
      case "scan-complete": {
        const regionCount = event.metadata.reduce(
          (total, { regions }) => total + regions.length,
          0,
        );
        const accounts = accountCount > 1 ? `${accountCount} accounts, ` : "";
        progress.succeed(
          `Scanned ${accounts}${regionCount} region(s) in ${formatDuration(
            Date.now() - startedAt,
          )}`,
        );
        break;
      }
      case "graph-start":
        progress.update("Building graph…");
        break;
      case "graph-complete":
        progress.succeed(
          `Built graph with ${event.nodeCount} nodes and ${event.edgeCount} edges`,
        );
        break;
      default:
        renderScanProgress(event);
    }
  };
}

/**
 * Scans each account in turn, then builds one visual and one informational graph covering all of them.
 * The first failure stops the run, is reported on the terminal and in the log file, and sets a non-zero exit code.
 *
 * The raw scan state is only needed to build the graphs, so it always goes to a new temporary directory.
 * Only the graph files are written to `graphDirectory`.
 */
export default async function scanAndGraph(
  infrascanClient: Infrascan,
  accounts: Account[],
  graphDirectoryOption: string,
): Promise<void> {
  const stateDirectory = mkdtempSync(join(tmpdir(), "infrascan-quickstart-"));
  const graphDirectory = resolve(graphDirectoryOption);
  mkdirSync(graphDirectory, { recursive: true });
  const logPath = join(stateDirectory, LOG_FILE);
  const logStream = createWriteStream(logPath, { flags: "w" });

  const progress = new ProgressLine();
  if (accounts.length > 1) {
    progress.log(`Scanning an environment of ${accounts.length} accounts`);
  }

  // Everything the SDK and scanners log goes to the log file rather than the terminal.
  const logger = createStreamLogger(logStream);
  try {
    const connector = buildFsConnector(stateDirectory, {
      createTargetDirectory: true,
    });
    const renderProgress = createRunProgressRenderer(progress, accounts.length);
    const graphs = await scanEnvironment(infrascanClient, accounts, connector, {
      logger,
      roleSessionName: ROLE_SESSION_NAME,
      onProgress: (event) => {
        // Saved before graphing, so a failed graph can be retried with `infrascan graph`.
        if (event.type === "scan-complete") {
          writeScanMetadata(stateDirectory, event.metadata);
        }
        renderProgress(event);
      },
    });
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
