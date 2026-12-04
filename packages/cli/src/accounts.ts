import type { SharedConfigFiles } from "@smithy/types";
import { getDefaultRegion } from "./config";
import type { ScanConfig } from "./config";
import {
  credentialSourceFromScanConfig,
  hasEnvCredentials,
} from "./credentials";
import type { CredentialSource } from "./credentials";

// Matches the fallback used by @infrascan/sdk when no default region is given.
const FALLBACK_REGION = "us-east-1";

/**
 * An account to scan, with its credentials and regions resolved.
 */
export type Account = {
  credentialSource: CredentialSource;
  defaultRegion: string;
  /** Regions to scan. Undefined scans every region enabled for the account, as in the scan command. */
  regions?: string[];
};

/**
 * The default region for an account: AWS_REGION, then the profile's region in the AWS config file, then us-east-1.
 */
export function defaultRegionFor(
  credentialSource: CredentialSource,
  awsConfig?: SharedConfigFiles,
): string {
  return (
    getDefaultRegion(
      awsConfig?.configFile,
      credentialSource.kind === "profile"
        ? credentialSource.profile
        : undefined,
    ) ?? FALLBACK_REGION
  );
}

/**
 * Resolves the accounts of an environment given in the scan config format, without prompting.
 * `regionOverride`, when not empty, replaces each account's regions, as --region does in the scan command.
 *
 * Throws when the environment lists no accounts, or when an account uses environment credentials which aren't set.
 * Messages name the account by its position, counting from 1.
 */
export function accountsFromScanConfig(
  config: ScanConfig,
  awsConfig?: SharedConfigFiles,
  regionOverride: readonly string[] = [],
): Account[] {
  if (config.length === 0) {
    throw new Error("The environment doesn't list any accounts.");
  }
  return config.map((accountConfig, index) => {
    const { regions, defaultRegion } = accountConfig;
    const credentialSource = credentialSourceFromScanConfig(accountConfig);
    if (credentialSource.kind === "env" && !hasEnvCredentials()) {
      throw new Error(
        `Account ${
          index + 1
        } uses environment credentials, but AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY aren't set.`,
      );
    }
    return {
      credentialSource,
      defaultRegion:
        defaultRegion ?? defaultRegionFor(credentialSource, awsConfig),
      regions: regionOverride.length > 0 ? [...regionOverride] : regions,
    };
  });
}
