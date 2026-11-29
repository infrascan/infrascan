import { createWriteStream, mkdirSync, mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join, relative, resolve } from "path";
import {
  CommandLineAction,
  CommandLineChoiceParameter,
  CommandLineStringListParameter,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import { loadSharedConfigFiles } from "@smithy/shared-ini-file-loader";
import buildFsConnector from "@infrascan/fs-connector";
import Infrascan from "@infrascan/sdk";
import type { ScanProgressEvent } from "@infrascan/sdk";
import { serializeGraph as serializeVisualGraph } from "@infrascan/cytoscape-serializer";
import { serializeGraph as serializeInformationalGraph } from "@infrascan/informational-serializer";
import { getDefaultRegion } from "../config";
import {
  CREDENTIAL_SOURCES,
  CredentialSource,
  CredentialSourceKind,
  describeCredentialSource,
  hasEnvCredentials,
  resolveCredentialProvider,
} from "../credentials";
import { ProgressLine, createStreamLogger, formatDuration } from "../progress";
import {
  GRAPH_FILE,
  INFORMATIONAL_GRAPH_FILE,
  writeGraphOutput,
  writeScanMetadata,
} from "../state";

// Matches the fallback used by @infrascan/sdk when no default region is given.
const FALLBACK_REGION = "us-east-1";
const ROLE_SESSION_NAME = "infrascan-cli-quickstart";
const LOG_FILE = "quickstart.log";

const USAGE_ERROR = "QuickstartUsageError";

/**
 * An error caused by how the command was invoked, which is reported without a stack trace.
 */
function usageError(message: string): Error {
  const err = new Error(message);
  err.name = USAGE_ERROR;
  return err;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function displayPath(path: string): string {
  const relativePath = relative(process.cwd(), path);
  return relativePath.startsWith("..") ? path : `./${relativePath}`;
}

/**
 * Renders the SDK's scan progress events onto a single status line, with a permanent line per completed region.
 */
function createScanProgressRenderer(progress: ProgressLine) {
  let sectionStartedAt = Date.now();
  return (event: ScanProgressEvent) => {
    switch (event.type) {
      case "account-start":
        progress.log(`Scanning account ${event.account}`);
        progress.update(`${event.account} › starting`);
        break;
      case "service-start":
        if (event.serviceIndex === 0) {
          sectionStartedAt = Date.now();
        }
        if (event.scope === "global") {
          progress.update(
            `${event.account} › global › ${event.service} (${
              event.serviceIndex + 1
            }/${event.serviceCount})`,
          );
        } else {
          progress.update(
            `${event.account} › ${event.region} [${event.regionIndex + 1}/${
              event.regionCount
            }] › ${event.service} (${event.serviceIndex + 1}/${
              event.serviceCount
            })`,
          );
        }
        break;
      case "service-complete":
        if (event.serviceIndex === event.serviceCount - 1) {
          const label = event.scope === "global" ? "global" : event.region;
          progress.log(
            `  ✔ ${label} · ${event.serviceCount} services · ${formatDuration(
              Date.now() - sectionStartedAt,
            )}`,
          );
        }
        break;
      default:
        break;
    }
  };
}

export default class QuickstartCmd extends CommandLineAction {
  #profile: CommandLineStringParameter;

  #roleToAssume: CommandLineStringParameter;

  #credentialSource: CommandLineChoiceParameter;

  #regions: CommandLineStringListParameter;

  #outputDirectory: CommandLineStringParameter;

  private infrascanClient: Infrascan;

  public constructor(infrascanClient: Infrascan) {
    super({
      actionName: "quickstart",
      summary: "Scans an AWS account and graphs it in one step",
      documentation:
        "Scans a single AWS account and generates both a visual (cytoscape) graph and an informational graph from the result.\n\n" +
        "Credentials and regions can be given as flags. Without them, the default credential provider chain and the default region from your AWS config are used.",
    });
    this.infrascanClient = infrascanClient;
  }

  protected onDefineParameters(): void {
    this.#profile = this.defineStringParameter({
      parameterLongName: "--profile",
      argumentName: "PROFILE",
      description:
        'AWS profile to scan with, from your shared config or credentials file. Equivalent to "profile" in the scan config file.',
    });
    this.#roleToAssume = this.defineStringParameter({
      parameterLongName: "--role-to-assume",
      argumentName: "ROLE_ARN",
      description:
        'ARN of an IAM role to assume for the scan, using the default credential provider chain. Equivalent to "roleToAssume" in the scan config file.',
    });
    this.#credentialSource = this.defineChoiceParameter({
      parameterLongName: "--credential-source",
      alternatives: [...CREDENTIAL_SOURCES],
      description:
        'Where to load credentials from. "profile" and "role" are implied by --profile and --role-to-assume. Use "env" for environment variables, or "default" for the default credential provider chain.',
    });
    this.#regions = this.defineStringListParameter({
      parameterLongName: "--region",
      argumentName: "REGION_TO_SCAN",
      description:
        "The region to scan. This flag can be provided many times e.g. --region us-east-1 --region eu-west-1",
    });
    this.#outputDirectory = this.defineStringParameter({
      parameterLongName: "--output",
      parameterShortName: "-o",
      argumentName: "PATH_TO_STATE_OUTPUT",
      description:
        "Location to save scan state and graphs to. Defaults to a new temporary directory, so the raw scan state doesn't build up in your working directory.",
    });
  }

  protected async onExecute(): Promise<void> {
    const awsConfig = await loadSharedConfigFiles().catch(() => undefined);

    let credentialSource: CredentialSource;
    let defaultRegion: string;
    let regions: string[];
    try {
      credentialSource = this.#resolveCredentialSource();
      defaultRegion =
        getDefaultRegion(
          awsConfig?.configFile,
          credentialSource.kind === "profile"
            ? credentialSource.profile
            : undefined,
        ) ?? FALLBACK_REGION;
      regions = this.#resolveRegions(defaultRegion);
    } catch (err) {
      if (err instanceof Error && err.name === USAGE_ERROR) {
        console.error(`✖ ${err.message}`);
        process.exitCode = 1;
        return;
      }
      throw err;
    }

    await this.#scanAndGraph(credentialSource, defaultRegion, regions);
  }

  #resolveCredentialSource(): CredentialSource {
    const profile = this.#profile.value;
    const roleToAssume = this.#roleToAssume.value;
    const explicitSource = this.#credentialSource.value as
      | CredentialSourceKind
      | undefined;

    if (profile && roleToAssume) {
      throw usageError(
        "--profile and --role-to-assume can't be used together.",
      );
    }
    let impliedSource: CredentialSourceKind | undefined;
    if (profile) {
      impliedSource = "profile";
    } else if (roleToAssume) {
      impliedSource = "role";
    }
    if (explicitSource && impliedSource && explicitSource !== impliedSource) {
      throw usageError(
        `--credential-source ${explicitSource} can't be combined with --${
          impliedSource === "profile" ? "profile" : "role-to-assume"
        }.`,
      );
    }

    const kind = explicitSource ?? impliedSource ?? "default";
    switch (kind) {
      case "profile":
        if (!profile) {
          throw usageError("--credential-source profile requires --profile.");
        }
        return { kind, profile };
      case "role":
        if (!roleToAssume) {
          throw usageError(
            "--credential-source role requires --role-to-assume.",
          );
        }
        return { kind, roleToAssume };
      case "env":
        if (!hasEnvCredentials()) {
          throw usageError(
            "AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY must be set to use environment credentials.",
          );
        }
        return { kind };
      default:
        return { kind: "default" };
    }
  }

  #resolveRegions(defaultRegion: string): string[] {
    return this.#regions.values.length > 0
      ? [...this.#regions.values]
      : [defaultRegion];
  }

  async #scanAndGraph(
    credentialSource: CredentialSource,
    defaultRegion: string,
    regions: string[],
  ): Promise<void> {
    const outputDirectory = this.#outputDirectory.value
      ? resolve(this.#outputDirectory.value)
      : mkdtempSync(join(tmpdir(), "infrascan-quickstart-"));
    mkdirSync(outputDirectory, { recursive: true });
    const logPath = join(outputDirectory, LOG_FILE);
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
      const connector = buildFsConnector(outputDirectory, {
        createTargetDirectory: true,
      });
      const scanMetadata = await this.infrascanClient.performScan(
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
      writeScanMetadata(outputDirectory, [scanMetadata]);
      progress.succeed(
        `Scanned ${scanMetadata.regions.length} region(s) in ${formatDuration(
          Date.now() - startedAt,
        )}`,
      );

      progress.update("Building graph…");
      const graphs = await this.infrascanClient.generateGraph(
        scanMetadata,
        connector,
        (graph) => ({
          visual: serializeVisualGraph(graph),
          informational: serializeInformationalGraph(graph),
        }),
        { logger },
      );
      const visualPath = writeGraphOutput(
        outputDirectory,
        graphs.visual,
        GRAPH_FILE,
      );
      const informationalPath = writeGraphOutput(
        outputDirectory,
        graphs.informational,
        INFORMATIONAL_GRAPH_FILE,
      );
      progress.succeed(
        `Built graph with ${graphs.informational.nodes.length} nodes and ${graphs.informational.edges.length} edges`,
      );

      progress.log("");
      progress.log(`  Visual graph:        ${displayPath(visualPath)}`);
      progress.log(`  Informational graph: ${displayPath(informationalPath)}`);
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
}
