import type { SharedConfigFiles } from "@smithy/types";
import { AccountConfig, getConfig } from "../../config";
import {
  credentialSourceFromScanConfig,
  hasEnvCredentials,
} from "../../credentials";
import type { LocalStore } from "../../store/local-store";
import { Account, AccountFlags, defaultRegionFor } from "./account";
import { errorMessage, usageError } from "../../errors";
import { assertEnvironmentFlag } from "./save";

/** True when the flags give credentials for an account. */
export function hasCredentialFlags(flags: AccountFlags): boolean {
  return Boolean(flags.profile || flags.roleToAssume || flags.credentialSource);
}

/**
 * Resolves accounts in the scan config format, read from `source`.
 * Regions given with --region replace each account's regions, as in the scan command.
 */
function toAccounts(
  config: AccountConfig[],
  source: string,
  flags: AccountFlags,
  awsConfig?: SharedConfigFiles,
): Account[] {
  if (config.length === 0) {
    throw usageError(`${source} doesn't list any accounts.`);
  }
  return config.map((accountConfig) => {
    const { regions, defaultRegion } = accountConfig;
    const credentialSource = credentialSourceFromScanConfig(accountConfig);
    const missingEnvCredentials =
      credentialSource.kind === "env" && !hasEnvCredentials();
    if (missingEnvCredentials) {
      throw usageError(
        `${source} uses environment credentials, but AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY aren't set.`,
      );
    }
    return {
      credentialSource,
      defaultRegion:
        defaultRegion ?? defaultRegionFor(credentialSource, awsConfig),
      regions: flags.regions.length > 0 ? [...flags.regions] : regions,
    };
  });
}

/**
 * Reads an environment (a group of accounts) from a file in the scan config format.
 * Regions given with --region replace each account's regions, as in the scan command.
 */
export default function readEnvironment(
  path: string,
  flags: AccountFlags,
  awsConfig?: SharedConfigFiles,
): Account[] {
  const credentialsGiven = hasCredentialFlags(flags);
  if (credentialsGiven) {
    throw usageError(
      "--config can't be combined with --profile, --role-to-assume or --credential-source.",
    );
  }
  let config;
  try {
    config = getConfig(path);
  } catch (err) {
    throw usageError(`Couldn't read ${path}: ${errorMessage(err)}`);
  }
  return toAccounts(config, path, flags, awsConfig);
}

/**
 * The accounts of the environment named with --env, when it's already saved in the store and neither --config nor
 * credential flags give other accounts. Undefined means quickstart sets the accounts up itself: no --env, other
 * accounts given, or no environment of that name in the store.
 *
 * Regions given with --region replace each account's regions for this run, as in `scan --env`, and aren't saved.
 */
export async function readSavedEnvironment(
  store: LocalStore,
  opts: { environment?: string; config?: string; flags: AccountFlags },
  awsConfig?: SharedConfigFiles,
): Promise<Account[] | undefined> {
  const { environment, config, flags } = opts;
  const credentialsGiven = hasCredentialFlags(flags);
  if (environment == null || config || credentialsGiven) {
    return undefined;
  }
  assertEnvironmentFlag(environment);
  let file;
  try {
    file = await store.readEnvironment(environment);
  } catch (err) {
    throw usageError(errorMessage(err));
  }
  if (file == null) return undefined;
  return toAccounts(
    file.accounts,
    `The environment ${environment} in ${store.root}`,
    flags,
    awsConfig,
  );
}
