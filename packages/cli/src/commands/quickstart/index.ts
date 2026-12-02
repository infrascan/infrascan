import {
  CommandLineAction,
  CommandLineChoiceParameter,
  CommandLineStringListParameter,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import { loadSharedConfigFiles } from "@smithy/shared-ini-file-loader";
import Infrascan from "@infrascan/sdk";
import { CREDENTIAL_SOURCES, CredentialSourceKind } from "../../credentials";
import { isPromptCancelled } from "../../prompts";
import { Account, resolveAccount } from "./account";
import { isUsageError } from "./errors";
import scanAndGraph from "./run";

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
        "Credentials and regions can be given as flags. Anything not given is prompted for when running in a terminal. " +
        "Outside of a terminal, the default credential provider chain and the default region from your AWS config are used.",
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
      argumentName: "PATH_TO_GRAPH_OUTPUT",
      description:
        "Directory to write the graph files to. The raw scan state and the scan log always go to a new temporary directory, so they don't build up in your working directory.",
      defaultValue: ".",
    });
  }

  protected async onExecute(): Promise<void> {
    const awsConfig = await loadSharedConfigFiles().catch(() => undefined);

    let account: Account;
    try {
      account = await resolveAccount(
        {
          profile: this.#profile.value,
          roleToAssume: this.#roleToAssume.value,
          credentialSource: this.#credentialSource.value as
            | CredentialSourceKind
            | undefined,
          regions: this.#regions.values,
        },
        awsConfig,
      );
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
      account,
      this.#outputDirectory.value as string,
    );
  }
}
