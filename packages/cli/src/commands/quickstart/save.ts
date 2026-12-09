import type { AccountConfig } from "../../config";
import {
  credentialSourceFromScanConfig,
  scanConfigFromCredentialSource,
} from "../../credentials";
import { isPromptCancelled, promptEnvironmentName } from "../../prompts";
import type { LocalStore } from "../../store/local-store";
import { ENVIRONMENT_RULE, isEnvironmentName } from "../../store/names";
import type { Account } from "./account";
import {
  EnvironmentExistsError,
  errorMessage,
  isUsageError,
  usageError,
} from "../../errors";

/** The environment quickstart saves into when none is named. */
export const DEFAULT_ENVIRONMENT = "default";

export interface SavedEnvironment {
  name: string;
  /** True when this run created the environment, false when it already held these accounts. */
  created: boolean;
}

/** The accounts as environment.json stores them. */
export function toAccountConfigs(accounts: Account[]): AccountConfig[] {
  return accounts.map(({ credentialSource, regions }) =>
    scanConfigFromCredentialSource(credentialSource, regions),
  );
}

/** One account's credentials and regions, as a string two equal accounts share. */
function accountKey(account: AccountConfig): string {
  const { regions, ...credentials } = scanConfigFromCredentialSource(
    credentialSourceFromScanConfig(account),
    account.regions,
  );
  return JSON.stringify([
    credentials,
    regions == null ? null : [...regions].sort(),
  ]);
}

/** True when both list the same accounts, each with the same credentials and regions, in the same order. */
export function sameAccounts(a: AccountConfig[], b: AccountConfig[]): boolean {
  return (
    a.length === b.length &&
    a.every((account, i) => accountKey(account) === accountKey(b[i]))
  );
}

function checkName(name: string): string | true {
  return isEnvironmentName(name) || `Use ${ENVIRONMENT_RULE}.`;
}

/** Throws a usage error when the name given with --env isn't a valid environment name. */
export function assertEnvironmentFlag(name: string): void {
  const problem = checkName(name);
  if (problem !== true) {
    throw usageError(
      `--env ${name} is not a valid environment name. ${problem}`,
    );
  }
}

/**
 * Saves the accounts as the environment `name`: "created" for a new environment, "reused" for one which already lists
 * these accounts, and "taken" for one with other accounts.
 */
async function saveAs(
  store: LocalStore,
  name: string,
  accounts: AccountConfig[],
): Promise<"created" | "reused" | "taken"> {
  const existing = await store.readEnvironment(name);
  if (existing != null) {
    return sameAccounts(existing.accounts, accounts) ? "reused" : "taken";
  }
  try {
    await store.createEnvironment({ name, accounts });
    return "created";
  } catch (err) {
    if (!(err instanceof EnvironmentExistsError)) throw err;
    // Another run created it first: compare its accounts instead.
    return saveAs(store, name, accounts);
  }
}

/**
 * Saves the accounts as an environment in the store, which quickstart then writes its snapshot into.
 *
 * The environment is the one named with --env; otherwise quickstart asks for a name, offering `default`, or uses
 * `default` when it can't prompt. A new name gets an environment.json, and the store is created on its first write.
 * An existing environment is reused when it lists the same accounts, and is never overwritten: with different accounts
 * quickstart asks for another name, or fails when it can't prompt.
 */
export async function saveEnvironment(
  store: LocalStore,
  accounts: Account[],
  opts: { name?: string; interactive: boolean },
): Promise<SavedEnvironment> {
  const accountConfigs = toAccountConfigs(accounts);
  let { name } = opts;
  if (name != null) {
    assertEnvironmentFlag(name);
  }
  if (name == null) {
    name = opts.interactive
      ? await promptEnvironmentName({
          defaultName: DEFAULT_ENVIRONMENT,
          validate: checkName,
        })
      : DEFAULT_ENVIRONMENT;
  }

  try {
    for (;;) {
      const outcome = await saveAs(store, name, accountConfigs);
      if (outcome !== "taken") return { name, created: outcome === "created" };
      const taken = `The environment ${name} already exists in ${store.root} with different accounts, and is never overwritten.`;
      if (!opts.interactive) {
        throw usageError(`${taken} Name another with --env.`);
      }
      console.log(`✖ ${taken}`);
      name = await promptEnvironmentName({ validate: checkName });
    }
  } catch (err) {
    const rethrowAsIs = isUsageError(err) || isPromptCancelled(err);
    if (rethrowAsIs) {
      throw err;
    }
    throw usageError(errorMessage(err));
  }
}
