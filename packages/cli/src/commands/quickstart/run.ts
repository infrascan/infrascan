import { createWriteStream, mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import buildFsConnector from "@infrascan/fs-connector";
import Infrascan from "@infrascan/sdk";
import type { Logger, ScanMetadata, ScanParallelism } from "@infrascan/sdk";
import type { Connector } from "@infrascan/shared-types";
import { buildSnapshotContents } from "../../graphs";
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
  writeScanMetadata,
} from "../../state";
import { DEFAULT_STORE, LocalStore } from "../../store/local-store";
import { writeSnapshot } from "../../store/write-snapshot";
import { Account, ROLE_SESSION_NAME } from "./account";
import { SnapshotWriteError, errorMessage } from "../../errors";
import { displayPath, formatNextSteps } from "./next-steps";
import createScanProgressRenderer from "./scan-progress";

const LOG_FILE = "quickstart.log";

/**
 * Scans one account into the connector's state.
 */
async function scanAccount(
  infrascanClient: Infrascan,
  connector: Connector,
  account: Account,
  parallelism: ScanParallelism,
  progress: ProgressLine,
  logger: Logger,
): Promise<ScanMetadata> {
  const { credentialSource, defaultRegion, regions } = account;
  progress.log(
    `Using ${describeCredentialSource(credentialSource)} · regions: ${
      regions?.join(", ") ?? "all enabled"
    }`,
  );
  progress.update("Connecting to AWS…");
  const renderScanProgress = createScanProgressRenderer(progress);
  return infrascanClient.performScan(
    resolveCredentialProvider(credentialSource, ROLE_SESSION_NAME),
    connector,
    {
      regions,
      defaultRegion,
      parallelism,
      logger,
      onProgress: (event) => {
        if (event.type === "regions-resolved" && regions != null) {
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
}

/**
 * Scans each account in turn, `parallelism.service` services at a time, then builds one visual and one informational graph covering all of them, and writes
 * them as a new snapshot of `environment` in the store.
 * The first failure stops the run, is reported on the terminal and in the log file, and sets a non-zero exit code.
 *
 * The raw scan state is only needed to build the graphs, so it goes to a temporary directory, which is deleted once
 * the snapshot is committed and kept when the run fails. The scan log goes to a temporary directory of its own,
 * which is always kept.
 */
export default async function scanAndGraph(
  infrascanClient: Infrascan,
  accounts: Account[],
  store: LocalStore,
  environment: string,
  parallelism: ScanParallelism,
): Promise<void> {
  const logDirectory = mkdtempSync(join(tmpdir(), "infrascan-quickstart-"));
  const logPath = join(logDirectory, LOG_FILE);
  const logStream = createWriteStream(logPath, { flags: "w" });

  const progress = new ProgressLine();
  if (accounts.length > 1) {
    progress.log(`Scanning an environment of ${accounts.length} accounts`);
  }

  // Everything the SDK and scanners log goes to the log file rather than the terminal.
  const logger = createStreamLogger(logStream);
  const startedAt = Date.now();
  try {
    const { ref, directory } = await writeSnapshot(
      store,
      environment,
      async (stateDirectory) => {
        const connector = buildFsConnector(stateDirectory, {
          createTargetDirectory: true,
        });
        const scanMetadata: ScanMetadata[] = [];
        for (const account of accounts) {
          scanMetadata.push(
            // Accounts are scanned one at a time so progress stays readable.
            await scanAccount(
              infrascanClient,
              connector,
              account,
              parallelism,
              progress,
              logger,
            ),
          );
        }
        writeScanMetadata(stateDirectory, scanMetadata);
        const regionCount = scanMetadata.reduce(
          (total, { regions }) => total + regions.length,
          0,
        );
        const accountCount =
          accounts.length > 1 ? `${accounts.length} accounts, ` : "";
        progress.succeed(
          `Scanned ${accountCount}${regionCount} region(s) in ${formatDuration(
            Date.now() - startedAt,
          )}`,
        );

        progress.update("Building graph…");
        const contents = await buildSnapshotContents(
          infrascanClient,
          scanMetadata,
          connector,
          logger,
        );
        progress.succeed(
          `Built graph with ${contents.informational.nodes.length} nodes and ${contents.informational.edges.length} edges`,
        );
        return contents;
      },
    );

    const visualPath = join(directory, GRAPH_FILE);
    const storeOption = store.root === DEFAULT_STORE ? undefined : store.root;
    progress.log("");
    progress.log(`  Environment:         ${environment}`);
    progress.log(`  Snapshot:            ${ref.id}`);
    progress.log(`  Saved in:            ${displayPath(directory)}`);
    progress.log(`  Visual graph:        ${displayPath(visualPath)}`);
    progress.log(
      `  Informational graph: ${displayPath(
        join(directory, INFORMATIONAL_GRAPH_FILE),
      )}`,
    );
    progress.log(`  Scan log:            ${displayPath(logPath)}`);
    progress.log("");
    for (const line of formatNextSteps({
      environment,
      store: storeOption,
    })) {
      progress.log(line);
    }
  } catch (err) {
    logStream.write(
      `${new Date().toISOString()} ERROR ${
        err instanceof Error ? err.stack : String(err)
      }\n`,
    );
    progress.fail(`Quickstart failed: ${errorMessage(err)}`);
    progress.log(`  See ${displayPath(logPath)} for details.`);
    if (err instanceof SnapshotWriteError) {
      progress.log(
        `  The raw scan state is kept in ${displayPath(err.scanDirectory)}.`,
      );
    }
    process.exitCode = 1;
  } finally {
    progress.stop();
    await new Promise<void>((done) => {
      logStream.end(done);
    });
  }
}
