import type { SharedConfigFiles } from "@smithy/types";
import { getConfig } from "../../config";
import { credentialSourceFromScanConfig } from "../../credentials";
import { Account, AccountFlags, defaultRegionFor } from "./account";
import { errorMessage, usageError } from "./errors";

/**
 * Reads an environment (a group of accounts) from a file in the scan config format.
 * Regions given with --region replace each account's regions, as in the scan command.
 */
export default function readEnvironment(
  path: string,
  flags: AccountFlags,
  awsConfig?: SharedConfigFiles,
): Account[] {
  if (flags.profile || flags.roleToAssume || flags.credentialSource) {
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
  if (!Array.isArray(config) || config.length === 0) {
    throw usageError(`${path} doesn't list any accounts.`);
  }
  return config.map(({ profile, roleToAssume, regions, defaultRegion }) => {
    const credentialSource = credentialSourceFromScanConfig(
      profile,
      roleToAssume,
    );
    return {
      credentialSource,
      defaultRegion:
        defaultRegion ?? defaultRegionFor(credentialSource, awsConfig),
      regions: flags.regions.length > 0 ? [...flags.regions] : regions,
    };
  });
}
