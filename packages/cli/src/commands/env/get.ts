import {
  CommandLineAction,
  CommandLineRemainder,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import { DEFAULT_STORE_LABEL } from "../../store/local-store";
import { credentialsOf, regionsOf, table } from "./format";
import { command } from "../quickstart/next-steps";
import {
  defineStoreParameter,
  environmentArgument,
  openStore,
  storeArgs,
} from "../store-option";

export default class EnvGetCmd extends CommandLineAction {
  readonly #store: CommandLineStringParameter;

  readonly #environment: CommandLineRemainder;

  public constructor() {
    super({
      actionName: "get",
      summary: "Shows an environment's accounts and snapshots",
      documentation: `Shows an environment in your store (${DEFAULT_STORE_LABEL} unless --store names another), e.g. "infrascan env get prod": the accounts and regions it scans, and its snapshots, oldest first.`,
    });
    this.#store = defineStoreParameter(this);
    this.#environment = this.defineCommandLineRemainder({
      description: "The environment to show, e.g. prod.",
    });
  }

  protected async onExecute(): Promise<void> {
    const environment = environmentArgument(this.#environment.values);
    const store = await openStore(this.#store);
    if (!(await store.hasEnvironment(environment))) {
      throw new Error(
        `There is no environment ${environment} in ${store.root}.`,
      );
    }
    const [file, snapshots] = await Promise.all([
      store.readEnvironment(environment),
      store.listSnapshots(environment),
    ]);

    const lines = [
      `Environment: ${environment}`,
      `Path:        ${store.environmentDirectory(environment)}`,
      "",
    ];
    if (file == null) {
      lines.push("Accounts: none (it has no environment.json)");
    } else {
      lines.push(`Accounts (${file.accounts.length}):`);
      for (const account of file.accounts) {
        lines.push(
          `  - ${credentialsOf(account)}, scanning ${regionsOf(account)}`,
        );
      }
    }
    lines.push("");
    if (snapshots.length === 0) {
      lines.push(
        `Snapshots: none yet. Scan it with: ${command([
          "infrascan",
          "scan",
          "--env",
          environment,
          ...storeArgs(this.#store, store),
        ])}`,
      );
    } else {
      lines.push(`Snapshots (${snapshots.length}):`);
      const rows = snapshots.map((ref) => [
        ref.id,
        ref.completedAt,
        ref.scans.map((scan) => scan.account).join(", ") || "-",
      ]);
      lines.push(
        table([["ID", "COMPLETED", "ACCOUNTS"], ...rows])
          .split("\n")
          .map((line) => `  ${line}`)
          .join("\n"),
      );
    }
    console.log(lines.join("\n"));
  }
}
