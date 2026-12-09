import type {
  CommandLineParameterProvider,
  CommandLineStringParameter,
} from "@rushstack/ts-command-line";
import {
  DEFAULT_STORE,
  DEFAULT_STORE_LABEL,
  LocalStore,
} from "../../store/local-store";
import { shellQuote } from "../quickstart/next-steps";

/** Defines the --store parameter every env subcommand takes. */
export function defineStoreParameter(
  provider: CommandLineParameterProvider,
): CommandLineStringParameter {
  return provider.defineStringParameter({
    parameterLongName: "--store",
    argumentName: "PATH_TO_STORE",
    description: `Store to use. Default: ${DEFAULT_STORE_LABEL}.`,
  });
}

/**
 * Opens the store named by --store, or the default one. A missing --store
 * path is a typo rather than an empty store, so it is an error.
 */
export async function openStore(
  parameter: CommandLineStringParameter,
): Promise<LocalStore> {
  const explicit = parameter.value;
  const store = new LocalStore(explicit ?? DEFAULT_STORE);
  if (explicit == null) return store;
  const state = await store.check();
  if (state === "missing") {
    throw new Error(`There is no store at ${store.root}.`);
  }
  return store;
}

/** An infrascan command line, quoted for pasting into a shell. */
export function command(...args: string[]): string {
  return ["infrascan", ...args].map((arg) => shellQuote(arg)).join(" ");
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
