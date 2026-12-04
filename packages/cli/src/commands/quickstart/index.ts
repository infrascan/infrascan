import {
  CommandLineAction,
  CommandLineChoiceParameter,
  CommandLineStringListParameter,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import { loadSharedConfigFiles } from "@smithy/shared-ini-file-loader";
import Infrascan from "@infrascan/sdk";
import { CREDENTIAL_SOURCES, CredentialSourceKind } from "../../credentials";
import { canPrompt, isPromptCancelled } from "../../prompts";
import type { Account } from "../../accounts";
import { AccountFlags } from "./account";
import readEnvironment from "./environment";
import { isUsageError } from "./errors";
import scanAndGraph from "./run";
import resolveAccounts from "./wizard";

export default class QuickstartCmd extends CommandLineAction {
  #config: CommandLineStringParameter;

  #profile: CommandLineStringParameter;

  #roleToAssume: CommandLineStringParameter;

  #credentialSource: CommandLineChoiceParameter;

  #regions: CommandLineStringListParameter;

  #outputDirectory: CommandLineStringParameter;

  private infrascanClient: Infrascan;

  public constructor(infrascanClient: Infrascan) {
    super({
      actionName: "quickstart",
      summary: "Scans AWS accounts and graphs them in one step",
      documentation:
        "Scans one or more AWS accounts and generates both a visual (cytoscape) graph and an informational graph covering all of them.\n\n" +
        "Pass an environment file with --config (the same format as the scan command) to scan several accounts. " +
        "For a single account, credentials and regions can be given as flags, and anything not given is prompted for. " +
        "Without credential flags, it also offers to add more accounts (each scanned in the --region regions, when given) and to save them as an environment file.\n\n" +
        "quickstart needs a terminal to prompt in, unless it's given an environment file with --config, which leaves nothing to prompt for. " +
        "Without a terminal (e.g. in CI), pass --config or use the scan and graph commands.",
    });
    this.infrascanClient = infrascanClient;
  }

  protected onDefineParameters(): void {
    this.#config = this.defineStringParameter({
      parameterLongName: "--config",
      parameterShortName: "-c",
      argumentName: "PATH_TO_CONFIG",
      description:
        "Environment file listing the accounts and regions to scan, in the same format as the scan command's config. Can't be combined with --profile, --role-to-assume or --credential-source.",
    });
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
        "The region to scan, applied to every account. This flag can be provided many times e.g. --region us-east-1 --region eu-west-1",
    });
    this.#outputDirectory = this.defineStringParameter({
      parameterLongName: "--output",
      parameterShortName: "-o",
      argumentName: "PATH_TO_GRAPH_OUTPUT",
      description:
        "Directory to write the graph files to. The raw scan state and the scan log always go to a new temporary directory, so they don't build up in your working directory.",
      defaultValue: ".",
    });
  }

  protected async onExecute(): Promise<void> {
    // An environment file leaves nothing to prompt for, so only the wizard needs a terminal.
    if (!this.#config.value && !canPrompt()) {
      console.error(
        "✖ quickstart needs a terminal to prompt in. Without one, pass an environment file with --config, or use `infrascan scan` and `infrascan graph`.",
      );
      process.exitCode = 1;
      return;
    }

    const awsConfig = await loadSharedConfigFiles().catch(() => undefined);

    const flags: AccountFlags = {
      profile: this.#profile.value,
      roleToAssume: this.#roleToAssume.value,
      credentialSource: this.#credentialSource.value as
        | CredentialSourceKind
        | undefined,
      regions: this.#regions.values,
    };

    let accounts: Account[];
    try {
      accounts = this.#config.value
        ? readEnvironment(this.#config.value, flags, awsConfig)
        : await resolveAccounts(flags, awsConfig);
    } catch (err) {
      if (isPromptCancelled(err)) {
        process.exitCode = 130;
        return;
      }
      if (isUsageError(err)) {
        console.error(`✖ ${err.message}`);
        process.exitCode = 1;
        return;
      }
      throw err;
    }

    await scanAndGraph(
      this.infrascanClient,
      accounts,
      this.#outputDirectory.value as string,
    );
  }
}
