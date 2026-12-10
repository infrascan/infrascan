import {
  CommandLineAction,
  CommandLineChoiceParameter,
  CommandLineIntegerParameter,
  CommandLineStringListParameter,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import { loadSharedConfigFiles } from "@smithy/shared-ini-file-loader";
import Infrascan from "@infrascan/sdk";
import type { ScanParallelism } from "@infrascan/sdk";
import { CREDENTIAL_SOURCES, CredentialSourceKind } from "../../credentials";
import { canPrompt, isPromptCancelled } from "../../prompts";
import {
  DEFAULT_STORE,
  DEFAULT_STORE_LABEL,
  LocalStore,
} from "../../store/local-store";
import { defineStoreParameter } from "../store-option";
import { Account, AccountFlags } from "./account";
import readEnvironment, { readSavedEnvironment } from "./environment";
import { isUsageError, usageError } from "../../errors";
import scanAndGraph from "./run";
import { DEFAULT_ENVIRONMENT, saveEnvironment } from "./save";
import resolveAccounts from "./wizard";

const DEFAULT_SERVICE_PARALLELISM = 3;

export default class QuickstartCmd extends CommandLineAction {
  #config: CommandLineStringParameter;

  #profile: CommandLineStringParameter;

  #roleToAssume: CommandLineStringParameter;

  #credentialSource: CommandLineChoiceParameter;

  #regions: CommandLineStringListParameter;

  #environment: CommandLineStringParameter;

  #store: CommandLineStringParameter;

  #serviceParallelism: CommandLineIntegerParameter;

  private infrascanClient: Infrascan;

  public constructor(infrascanClient: Infrascan) {
    super({
      actionName: "quickstart",
      summary: "Scan AWS accounts and graph them in one step",
      documentation: [
        "Scan AWS accounts, graph them, and save the result as a new snapshot of an environment in your store.",
        [
          "Accounts come from the first of these that applies:",
          "  --config FILE      an environment file, in the scan config format",
          "  credential flags   one account; you're prompted for anything missing",
          "  --env NAME         the accounts saved for that environment",
          "  prompts            one or more accounts, set up interactively",
        ].join("\n"),
        "--region replaces each account's regions. For a saved environment, only for this run.",
        `The snapshot is saved to the --env environment, or one you name when asked ("${DEFAULT_ENVIRONMENT}" without a terminal). An existing environment is reused only if it lists the same accounts. It's never overwritten.`,
        'Without a terminal (e.g. CI), pass --config or a saved --env, or use "infrascan scan".',
        "Examples:\n  infrascan quickstart\n  infrascan quickstart --profile prod-admin --region eu-west-1 --env prod\n  infrascan quickstart --env prod\n  infrascan quickstart --env prod --service-parallelism 5",
      ].join("\n\n"),
    });
    this.infrascanClient = infrascanClient;
  }

  protected onDefineParameters(): void {
    this.#config = this.defineStringParameter({
      parameterLongName: "--config",
      parameterShortName: "-c",
      argumentName: "PATH_TO_CONFIG",
      description:
        "Environment file listing accounts and regions, in the scan config format. Not with credential flags.",
    });
    this.#profile = this.defineStringParameter({
      parameterLongName: "--profile",
      argumentName: "PROFILE",
      description:
        'AWS profile to scan with. Same as "profile" in a scan config.',
    });
    this.#roleToAssume = this.defineStringParameter({
      parameterLongName: "--role-to-assume",
      argumentName: "ROLE_ARN",
      description:
        'IAM role to assume, using the default credential chain. Same as "roleToAssume" in a scan config.',
    });
    this.#credentialSource = this.defineChoiceParameter({
      parameterLongName: "--credential-source",
      alternatives: [...CREDENTIAL_SOURCES],
      description:
        'Where credentials come from. "env": environment variables. "default": the default credential chain. --profile and --role-to-assume imply "profile" and "role".',
    });
    this.#regions = this.defineStringListParameter({
      parameterLongName: "--region",
      argumentName: "REGION_TO_SCAN",
      description: "Region to scan in every account. Repeatable.",
    });
    this.#environment = this.defineStringParameter({
      parameterLongName: "--env",
      argumentName: "ENVIRONMENT",
      description:
        "Environment to save into, or saved environment to scan, e.g. prod.",
    });
    this.#store = defineStoreParameter(
      this,
      `Store to save into. Default: ${DEFAULT_STORE_LABEL}.`,
    );
    this.#serviceParallelism = this.defineIntegerParameter({
      parameterLongName: "--service-parallelism",
      argumentName: "COUNT",
      defaultValue: DEFAULT_SERVICE_PARALLELISM,
      description:
        "How many services to scan at once in each account. A slow service only holds up its own stream.",
    });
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
    const parallelism: ScanParallelism = {
      service: this.#serviceParallelism.value as number,
    };

    let accounts: Account[];
    let environment: string;
    try {
      if (parallelism.service < 1) {
        throw usageError("--service-parallelism must be at least 1.");
      }
      const saved = await readSavedEnvironment(
        store,
        {
          environment: this.#environment.value,
          config: this.#config.value,
          flags,
        },
        awsConfig,
      );
      if (saved != null) {
        accounts = saved;
        environment = this.#environment.value as string;
        console.log(
          `✔ Scanning environment ${environment} with its saved accounts from ${store.root}`,
        );
      } else {
        // An environment file leaves nothing to prompt for, so only the wizard needs a terminal.
        const interactive = canPrompt();
        if (!this.#config.value && !interactive) {
          throw usageError(
            "quickstart needs a terminal to prompt in. Without one, pass an environment file with --config, name an environment saved in the store with --env, or use `infrascan scan` and `infrascan graph`.",
          );
        }
        accounts = this.#config.value
          ? readEnvironment(this.#config.value, flags, awsConfig)
          : await resolveAccounts(flags, awsConfig);
        const created = await saveEnvironment(store, accounts, {
          name: this.#environment.value,
          interactive,
        });
        environment = created.name;
        console.log(
          created.created
            ? `✔ Saved environment ${environment} in ${store.root}`
            : `✔ Scanning into environment ${environment}`,
        );
      }
    } catch (err) {
      const cancelled = isPromptCancelled(err);
      if (cancelled) {
        process.exitCode = 130;
        return;
      }
      const usageProblem = isUsageError(err);
      if (usageProblem) {
        console.error(`✖ ${err.message}`);
        process.exitCode = 1;
        return;
      }
      throw err;
    }

    await scanAndGraph(
      this.infrascanClient,
      accounts,
      store,
      environment,
      parallelism,
    );
  }
}
