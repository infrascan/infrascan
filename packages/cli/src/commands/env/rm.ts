import { confirm } from "@inquirer/prompts";
import {
  CommandLineAction,
  CommandLineFlagParameter,
  CommandLineRemainder,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import { canPrompt, isPromptCancelled } from "../../prompts";
import { DEFAULT_STORE_LABEL } from "../../store/local-store";
import { plural } from "./format";
import { command } from "../quickstart/next-steps";
import {
  defineStoreParameter,
  environmentArgument,
  openStore,
  storeArgs,
} from "../store-option";

/** Asks before deleting. Cancelling with ctrl+c keeps the environment. */
async function confirmDelete(message: string): Promise<boolean> {
  try {
    return await confirm({ message, default: false });
  } catch (err) {
    if (isPromptCancelled(err)) return false;
    throw err;
  }
}

export default class EnvRmCmd extends CommandLineAction {
  readonly #store: CommandLineStringParameter;

  readonly #yes: CommandLineFlagParameter;

  readonly #environment: CommandLineRemainder;

  public constructor() {
    super({
      actionName: "rm",
      summary: "Deletes an environment and its snapshots",
      documentation: `Deletes an environment from your store (${DEFAULT_STORE_LABEL} unless --store names another), e.g. "infrascan env rm prod": its environment.json and every snapshot. It can't be undone. An environment holding snapshots is only deleted once you confirm, or with --yes. Without a terminal to ask in, it needs --yes.`,
    });
    this.#store = defineStoreParameter(this);
    this.#yes = this.defineFlagParameter({
      parameterLongName: "--yes",
      parameterShortName: "-y",
      description:
        "Deletes the environment without asking, even when it holds snapshots.",
    });
    this.#environment = this.defineCommandLineRemainder({
      description: "The environment to delete, e.g. prod.",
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

    // Uncommitted snapshot folders count too: their scan may still be running.
    const [folders, committed] = await Promise.all([
      store.countSnapshotFolders(environment),
      store.listSnapshots(environment),
    ]);
    if (folders > 0 && !this.#yes.value) {
      const contents = [
        committed.length > 0 ? plural(committed.length, "snapshot") : null,
        folders > committed.length
          ? plural(folders - committed.length, "incomplete snapshot")
          : null,
      ]
        .filter((part) => part != null)
        .join(" and ");
      const holds = `The environment ${environment} holds ${contents}`;
      if (!canPrompt()) {
        throw new Error(
          `${holds}. To delete it, run: ${command([
            "infrascan",
            "env",
            "rm",
            environment,
            ...storeArgs(this.#store, store),
            "--yes",
          ])}`,
        );
      }
      if (!(await confirmDelete(`${holds}. Delete it?`))) {
        console.log(`Kept the environment ${environment}.`);
        return;
      }
    }

    await store.removeEnvironment(environment);
    console.log(`Deleted the environment ${environment} from ${store.root}.`);
  }
}
