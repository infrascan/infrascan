import type {
  CommandLineParameterProvider,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import {
  DEFAULT_STORE,
  DEFAULT_STORE_LABEL,
  LocalStore,
} from "../store/local-store";

/** Defines a command's --store parameter. */
export function defineStoreParameter(
  provider: CommandLineParameterProvider,
  description = `The store holding the environments. Defaults to ${DEFAULT_STORE_LABEL}.`,
): CommandLineStringParameter {
  return provider.defineStringParameter({
    parameterLongName: "--store",
    argumentName: "PATH_TO_STORE",
    description,
  });
}

/**
 * Opens the store named by --store, or the default one, refusing a directory
 * which is not a store. A missing default store is an empty store, but a
 * missing --store path is a typo, so it is an error.
 */
export async function openStore(
  parameter: CommandLineStringParameter,
): Promise<LocalStore> {
  const explicit = parameter.value;
  const store = new LocalStore(explicit ?? DEFAULT_STORE);
  const state = await store.check();
  if (explicit != null && state === "missing") {
    throw new Error(`There is no store at ${store.root}.`);
  }
  return store;
}

/** The --store arguments which name `store`, when it is not the default one. */
export function storeArgs(
  parameter: CommandLineStringParameter,
  store: LocalStore,
): string[] {
  return parameter.value != null ? ["--store", store.root] : [];
}

/**
 * The environment named by a subcommand's positional arguments. Exactly one
 * is expected.
 */
export function environmentArgument(values: readonly string[]): string {
  if (values.length !== 1) {
    throw new Error(
      values.length === 0
        ? "Name the environment, e.g. prod."
        : `Expected one environment, but got ${values.length}: ${values.join(
            " ",
          )}.`,
    );
  }
  return values[0];
}
