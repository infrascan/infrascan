import {
  CommandLineAction,
  CommandLineStringListParameter,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import buildFsConnector from "@infrascan/fs-connector";
import { loadSharedConfigFiles } from "@smithy/shared-ini-file-loader";
import type { ParsedIniData } from "@smithy/types";
import Infrascan from "@infrascan/sdk";
import type { ScanMetadata } from "@infrascan/sdk";
import type { Connector } from "@infrascan/shared-types";
import { ScanConfig, getConfig, getDefaultRegion } from "../config";
import {
  credentialSourceFromScanConfig,
  resolveCredentialProvider,
} from "../credentials";
import { buildSnapshotContents } from "../graphs";
import { writeScanMetadata } from "../state";
import {
  DEFAULT_STORE,
  DEFAULT_STORE_LABEL,
  LocalStore,
} from "../store/local-store";
import { writeSnapshot } from "../store/write-snapshot";

const DEFAULT_OUTPUT_DIRECTORY = "./state";

export default class ScanCmd extends CommandLineAction {
  private _config: CommandLineStringParameter;

  private infrascanClient: Infrascan;

  private _outputDirectory: CommandLineStringParameter;

  private _regions: CommandLineStringListParameter;

  private _environment: CommandLineStringParameter;

  private _store: CommandLineStringParameter;

  public constructor(infrascanClient: Infrascan) {
    super({
      actionName: "scan",
      summary: "Scans a set of AWS accounts",
      documentation:
        "Reads in config of accounts, regions and services to scans, and executes a scan against each in turn.\n\n" +
        "With --env, scans an environment saved in the store (by quickstart) and writes a new snapshot of it, with both graphs, into the store, where infrascan mcp serves it. " +
        "Without --env, the raw scan output is saved to the directory given with --output, for the graph command.",
    });
    this.infrascanClient = infrascanClient;
  }

  protected onDefineParameters(): void {
    this._config = this.defineStringParameter({
      parameterLongName: "--config",
      parameterShortName: "-c",
      argumentName: "PATH_TO_CONFIG",
      description:
        "Config to use for the scan. Can't be combined with --env, which reads the environment's config from the store.",
    });

    this._outputDirectory = this.defineStringParameter({
      parameterLongName: "--output",
      parameterShortName: "-o",
      argumentName: "PATH_TO_STATE_OUTPUT",
      description: `Location to save scan output to. Defaults to ${DEFAULT_OUTPUT_DIRECTORY}. Can't be combined with --env, which writes into the store.`,
    });
    this._regions = this.defineStringListParameter({
      parameterLongName: "--region",
      argumentName: "REGION_TO_SCAN",
      description:
        "The region to scan. This flag can be provided many times e.g. --region us-east-1 --region eu-west-1",
    });
    this._environment = this.defineStringParameter({
      parameterLongName: "--env",
      argumentName: "ENVIRONMENT",
      description:
        "An environment saved in the store, e.g. prod. Scans its accounts and writes a new snapshot of it into the store.",
    });
    this._store = this.defineStringParameter({
      parameterLongName: "--store",
      argumentName: "PATH_TO_STORE",
      description: `The store to read the environment from and write the snapshot to, with --env. Defaults to ${DEFAULT_STORE_LABEL}.`,
    });
  }

  private async scanAccounts(
    scanConfig: ScanConfig,
    connector: Connector,
    awsConfig: ParsedIniData | undefined,
  ): Promise<ScanMetadata[]> {
    const runtimeRegionsToScan = (
      this._regions.values.length > 0 ? this._regions.values : undefined
    ) as string[] | undefined;

    const metadata: ScanMetadata[] = [];
    for (const accountConfig of scanConfig) {
      // Resolving credentials is left up to the SDK — performing a full scan can take some time, so the SDK may need to refresh credentials.
      const {
        profile,
        regions,
        defaultRegion: configDefaultRegion,
      } = accountConfig;

      const credentialSource = credentialSourceFromScanConfig(accountConfig);
      if (credentialSource.kind === "default") {
        console.log(
          "No profile or role given, falling back to default provider chain.",
        );
      } else if (credentialSource.kind === "env") {
        console.log("Using credentials from environment variables.");
      }
      const credentials = resolveCredentialProvider(credentialSource);

      const defaultRegion =
        configDefaultRegion ?? getDefaultRegion(awsConfig, profile);
      const accountMetadata = await this.infrascanClient.performScan(
        credentials,
        connector,
        { regions: runtimeRegionsToScan ?? regions, defaultRegion },
      );
      metadata.push(accountMetadata);
    }
    return metadata;
  }

  private async scanEnvironment(
    environment: string,
    awsConfig: ParsedIniData | undefined,
  ): Promise<void> {
    if (this._config.value || this._outputDirectory.value) {
      throw new Error(
        "--env can't be combined with --config or --output: the environment's config comes from the store, and the snapshot is written into it.",
      );
    }
    const store = new LocalStore(this._store.value ?? DEFAULT_STORE);
    const file = await store.readEnvironment(environment);
    if (file == null) {
      throw new Error(
        `There is no environment ${environment} in ${store.root}. Create it with: infrascan quickstart --env ${environment}`,
      );
    }
    if (file.accounts.length === 0) {
      throw new Error(`The environment ${environment} lists no accounts.`);
    }

    const { ref, directory } = await writeSnapshot(
      store,
      environment,
      async (scanDirectory) => {
        const connector = buildFsConnector(scanDirectory, {
          createTargetDirectory: true,
        });
        const scans = await this.scanAccounts(
          file.accounts,
          connector,
          awsConfig,
        );
        writeScanMetadata(scanDirectory, scans);
        return buildSnapshotContents(this.infrascanClient, scans, connector);
      },
    );
    console.log(`Snapshot ${ref.id} written to ${directory}`);
  }

  protected async onExecute(): Promise<void> {
    const awsConfig = await loadSharedConfigFiles().catch((err) => {
      console.warn(
        `Failed to load AWS config file, falling back to @infrascan/sdk defaults. (${err.message})`,
      );
      return undefined;
    });

    if (this._environment.value != null) {
      await this.scanEnvironment(
        this._environment.value,
        awsConfig?.configFile,
      );
      return;
    }
    if (this._store.value != null) {
      throw new Error(
        "--store needs --env: without it, the scan output goes to --output.",
      );
    }

    const scanConfig = this._config.value
      ? getConfig(this._config.value)
      : ([
          {
            defaultRegion: getDefaultRegion(awsConfig?.configFile),
          },
        ] as ScanConfig);

    const outputDirectory =
      this._outputDirectory.value ?? DEFAULT_OUTPUT_DIRECTORY;
    const connector = buildFsConnector(outputDirectory, {
      createTargetDirectory: true,
    });
    const metadata = await this.scanAccounts(
      scanConfig,
      connector,
      awsConfig?.configFile,
    );
    writeScanMetadata(outputDirectory, metadata);
  }
}
