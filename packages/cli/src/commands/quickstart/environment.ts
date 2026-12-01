import type { SharedConfigFiles } from "@smithy/types";
import { getConfig } from "../../config";
import {
  credentialSourceFromScanConfig,
  hasEnvCredentials,
} from "../../credentials";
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
  if (config.length === 0) {
    throw usageError(`${path} doesn't list any accounts.`);
  }
  return config.map((accountConfig) => {
    const { regions, defaultRegion } = accountConfig;
    const credentialSource = credentialSourceFromScanConfig(accountConfig);
    if (credentialSource.kind === "env" && !hasEnvCredentials()) {
      throw usageError(
        `${path} uses environment credentials, but AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY aren't set.`,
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
