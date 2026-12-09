import { confirm } from "@inquirer/prompts";
import {
  CommandLineAction,
  CommandLineFlagParameter,
  CommandLineRemainder,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import { canPrompt, isPromptCancelled } from "../../prompts";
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
    const cancelled = isPromptCancelled(err);
    if (cancelled) return false;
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
      summary: "Delete an environment and its snapshots",
      documentation: [
        "Delete an environment and all its snapshots. This can't be undone.",
        "If it has snapshots, rm asks first. --yes skips the prompt, and is required without a terminal.",
        "Example:\n  infrascan env rm prod",
      ].join("\n\n"),
    });
    this.#store = defineStoreParameter(this);
    this.#yes = this.defineFlagParameter({
      parameterLongName: "--yes",
      parameterShortName: "-y",
      description: "Delete without asking.",
    });
    this.#environment = this.defineCommandLineRemainder({
      description: "Environment to delete, e.g. prod.",
    });
  }

  protected async onExecute(): Promise<void> {
    const environment = environmentArgument(this.#environment.values);
    const store = await openStore(this.#store);
    const exists = await store.hasEnvironment(environment);
    if (!exists) {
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
      const interactive = canPrompt();
      if (!interactive) {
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
      const confirmed = await confirmDelete(`${holds}. Delete it?`);
      if (!confirmed) {
        console.log(`Kept the environment ${environment}.`);
        return;
      }
    }

    await store.removeEnvironment(environment);
    console.log(`Deleted the environment ${environment} from ${store.root}.`);
  }
}
