import {
  CommandLineAction,
  CommandLineChoiceParameter,
  CommandLineStringListParameter,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import { loadSharedConfigFiles } from "@smithy/shared-ini-file-loader";
import type { SharedConfigFiles } from "@smithy/types";
import Infrascan from "@infrascan/sdk";
import { CREDENTIAL_SOURCES, CredentialSourceKind } from "../../credentials";
import { canPrompt, isPromptCancelled } from "../../prompts";
import {
  DEFAULT_STORE,
  DEFAULT_STORE_LABEL,
  LocalStore,
} from "../../store/local-store";
import { Account, AccountFlags } from "./account";
import readEnvironment, {
  hasCredentialFlags,
  readSavedEnvironment,
} from "./environment";
import { isUsageError, usageError } from "./errors";
import scanAndGraph from "./run";
import {
  DEFAULT_ENVIRONMENT,
  assertEnvironmentFlag,
  saveEnvironment,
} from "./save";
import resolveAccounts from "./wizard";

export default class QuickstartCmd extends CommandLineAction {
  #config: CommandLineStringParameter;

  #profile: CommandLineStringParameter;

  #roleToAssume: CommandLineStringParameter;

  #credentialSource: CommandLineChoiceParameter;

  #regions: CommandLineStringListParameter;

  #environment: CommandLineStringParameter;

  #store: CommandLineStringParameter;

  private infrascanClient: Infrascan;

  public constructor(infrascanClient: Infrascan) {
    super({
      actionName: "quickstart",
      summary: "Scans AWS accounts and graphs them in one step",
      documentation:
        "Scans one or more AWS accounts and generates both a visual (cytoscape) graph and an informational graph covering all of them.\n\n" +
        `Every run is saved as a new snapshot of an environment in your Infrascan store (${DEFAULT_STORE_LABEL}, or the one given with --store), where infrascan mcp serves it and infrascan scan --env scans it again. ` +
        `The environment is the one named with --env; otherwise quickstart asks for a name, or uses "${DEFAULT_ENVIRONMENT}" without a terminal. ` +
        "When --env names an environment already saved in the store, and neither --config nor credential flags are given, quickstart scans its saved accounts without asking anything (--region replaces their regions for this run). " +
        "An existing environment is reused when it lists the same accounts, and is never overwritten.\n\n" +
        "Pass an environment file with --config (the same format as the scan command) to scan several accounts. " +
        "For a single account, credentials and regions can be given as flags, and anything not given is prompted for. " +
        "Without credential flags, it also offers to add more accounts (each scanned in the --region regions, when given).\n\n" +
        "quickstart needs a terminal to prompt in, unless it's given an environment file with --config or names a saved environment with --env, which leave nothing to prompt for. " +
        "Without a terminal (e.g. in CI), pass --config or --env, or use the scan and graph commands.",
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
    this.#environment = this.defineStringParameter({
      parameterLongName: "--env",
      argumentName: "ENVIRONMENT",
      description: `The environment to save the scan into, e.g. prod. An environment already saved in the store is scanned with its saved accounts, unless --config or credential flags are given. Without it, quickstart asks for a name, or uses "${DEFAULT_ENVIRONMENT}" without a terminal.`,
    });
    this.#store = this.defineStringParameter({
      parameterLongName: "--store",
      argumentName: "PATH_TO_STORE",
      description: `The store to save the scan into. Defaults to ${DEFAULT_STORE_LABEL}.`,
    });
  }

  /**
   * The accounts of the environment named with --env, when it's already saved in the store and no --config or
   * credential flags give other accounts. Undefined means quickstart sets the accounts up itself.
   */
  async #savedAccounts(
    store: LocalStore,
    flags: AccountFlags,
    awsConfig?: SharedConfigFiles,
  ): Promise<Account[] | undefined> {
    const name = this.#environment.value;
    if (name == null || this.#config.value || hasCredentialFlags(flags)) {
      return undefined;
    }
    assertEnvironmentFlag(name);
    return readSavedEnvironment(store, name, flags, awsConfig);
  }

  protected async onExecute(): Promise<void> {
    const awsConfig = await loadSharedConfigFiles().catch(() => undefined);

    const flags: AccountFlags = {
      profile: this.#profile.value,
      roleToAssume: this.#roleToAssume.value,
      credentialSource: this.#credentialSource.value as
        | CredentialSourceKind
        | undefined,
      regions: this.#regions.values,
    };
    const store = new LocalStore(this.#store.value ?? DEFAULT_STORE);

    let accounts: Account[];
    let environment: string;
    try {
      const saved = await this.#savedAccounts(store, flags, awsConfig);
      if (saved != null) {
        accounts = saved;
        environment = this.#environment.value as string;
        console.log(
          `✔ Scanning environment ${environment} with its saved accounts from ${store.root}`,
        );
      } else {
        // An environment file leaves nothing to prompt for, so only the wizard needs a terminal.
        if (!this.#config.value && !canPrompt()) {
          throw usageError(
            "quickstart needs a terminal to prompt in. Without one, pass an environment file with --config, name an environment saved in the store with --env, or use `infrascan scan` and `infrascan graph`.",
          );
        }
        accounts = this.#config.value
          ? readEnvironment(this.#config.value, flags, awsConfig)
          : await resolveAccounts(flags, awsConfig);
        const created = await saveEnvironment(store, accounts, {
          name: this.#environment.value,
          interactive: canPrompt(),
        });
        environment = created.name;
        console.log(
          created.created
            ? `✔ Saved environment ${environment} in ${store.root}`
            : `✔ Scanning into environment ${environment}`,
        );
      }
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

    await scanAndGraph(this.infrascanClient, accounts, store, environment);
  }
}
