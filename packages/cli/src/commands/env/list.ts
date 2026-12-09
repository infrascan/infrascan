import {
  CommandLineAction,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import { DEFAULT_STORE_LABEL } from "../../store/local-store";
import { table } from "./format";
import { defineStoreParameter, openStore } from "../store-option";

export default class EnvListCmd extends CommandLineAction {
  readonly #store: CommandLineStringParameter;

  public constructor() {
    super({
      actionName: "list",
      summary: "Lists the environments in your store",
      documentation: `Lists the environments in your store (${DEFAULT_STORE_LABEL} unless --store names another), with how many accounts each scans, how many snapshots it holds and when it was last scanned.`,
    });
    this.#store = defineStoreParameter(this);
  }

  protected async onExecute(): Promise<void> {
    const store = await openStore(this.#store);
    const environments = await store.listEnvironments();
    if (environments.length === 0) {
      console.log(
        `There are no environments in ${store.root}. Create one with: infrascan quickstart`,
      );
      return;
    }

    const rows = await Promise.all(
      environments.map(async (environment) => {
        const [file, snapshots] = await Promise.all([
          // A broken environment.json shouldn't hide the other environments.
          store.readEnvironment(environment).catch((err: unknown) => {
            console.error(
              `Warning: ${err instanceof Error ? err.message : String(err)}`,
            );
            return undefined;
          }),
          store.listSnapshots(environment),
        ]);
        return [
          environment,
          file != null ? String(file.accounts.length) : "-",
          String(snapshots.length),
          snapshots.at(-1)?.completedAt ?? "never",
        ];
      }),
    );
    console.log(
      table([["NAME", "ACCOUNTS", "SNAPSHOTS", "LAST SCANNED"], ...rows]),
    );
  }
}
