import { STSClient, GetCallerIdentityCommand } from "@aws-sdk/client-sts";
import { EC2Client, DescribeRegionsCommand } from "@aws-sdk/client-ec2";
import type { SharedConfigFiles } from "@smithy/types";
import type { CredentialProviderFactory } from "@infrascan/sdk";
import { getDefaultRegion } from "../../config";
import {
  CredentialSource,
  CredentialSourceKind,
  describeCredentialSource,
  hasEnvCredentials,
  listProfiles,
  resolveCredentialProvider,
} from "../../credentials";
import {
  canPrompt,
  promptCredentialSource,
  promptProfile,
  promptRegions,
  promptRegionsFreeform,
  promptRoleArn,
} from "../../prompts";
import { ProgressLine } from "../../progress";
import { errorMessage, usageError } from "./errors";

// Matches the fallback used by @infrascan/sdk when no default region is given.
const FALLBACK_REGION = "us-east-1";
export const ROLE_SESSION_NAME = "infrascan-cli-quickstart";

/**
 * The credential and region flags given to the command.
 */
export type AccountFlags = {
  profile?: string;
  roleToAssume?: string;
  credentialSource?: CredentialSourceKind;
  regions: readonly string[];
};

/**
 * An account to scan, with its credentials and regions resolved.
 */
export type Account = {
  credentialSource: CredentialSource;
  defaultRegion: string;
  /** Regions to scan. Undefined scans every region enabled for the account, as in the scan command. */
  regions?: string[];
};

async function getCallerArn(
  credentials: CredentialProviderFactory,
  region: string,
): Promise<string | undefined> {
  const sts = new STSClient({ region, credentials: await credentials(region) });
  const { Arn } = await sts.send(new GetCallerIdentityCommand({}));
  return Arn;
}

/**
 * Lists the regions enabled for the account (excludes opt-in regions which haven't been enabled).
 */
async function listEnabledRegions(
  credentials: CredentialProviderFactory,
  region: string,
): Promise<string[]> {
  const ec2 = new EC2Client({ region, credentials: await credentials(region) });
  const { Regions } = await ec2.send(new DescribeRegionsCommand({}));
  return (Regions ?? [])
    .map(({ RegionName }) => RegionName)
    .filter((name): name is string => name != null)
    .sort();
}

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
 * Works out the credential source from the flags, prompting for anything missing when running in a terminal.
 */
async function resolveCredentialSource(
  flags: AccountFlags,
  awsConfig?: SharedConfigFiles,
): Promise<CredentialSource> {
  const { profile, roleToAssume, credentialSource: explicitSource } = flags;

  if (profile && roleToAssume) {
    throw usageError("--profile and --role-to-assume can't be used together.");
  }
  let impliedSource: CredentialSourceKind | undefined;
  if (profile) {
    impliedSource = "profile";
  } else if (roleToAssume) {
    impliedSource = "role";
  }
  if (explicitSource && impliedSource && explicitSource !== impliedSource) {
    throw usageError(
      `--credential-source ${explicitSource} can't be combined with --${
        impliedSource === "profile" ? "profile" : "role-to-assume"
      }.`,
    );
  }

  const profiles = listProfiles(awsConfig);
  let kind = explicitSource ?? impliedSource;
  if (kind == null) {
    if (!canPrompt()) {
      return { kind: "default" };
    }
    kind = await promptCredentialSource({
      envCredentialsAvailable: hasEnvCredentials(),
      profiles,
    });
  }

  switch (kind) {
    case "profile": {
      if (profile) {
        return { kind, profile };
      }
      if (!canPrompt()) {
        throw usageError(
          "--credential-source profile requires --profile when not running in a terminal.",
        );
      }
      if (profiles.length === 0) {
        throw usageError(
          "No profiles found in your AWS config or credentials files.",
        );
      }
      return { kind, profile: await promptProfile(profiles, awsConfig) };
    }
    case "role": {
      if (roleToAssume) {
        return { kind, roleToAssume };
      }
      if (!canPrompt()) {
        throw usageError(
          "--credential-source role requires --role-to-assume when not running in a terminal.",
        );
      }
      return { kind, roleToAssume: await promptRoleArn() };
    }
    case "env":
      if (!hasEnvCredentials()) {
        throw usageError(
          "AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY must be set to use environment credentials.",
        );
      }
      return { kind };
    default:
      return { kind: "default" };
  }
}

/**
 * Works out the regions to scan. When prompting, the credentials are checked first and used to list the account's
 * regions.
 */
async function resolveRegions(
  credentialSource: CredentialSource,
  defaultRegion: string,
  regionFlags: readonly string[],
): Promise<string[]> {
  if (regionFlags.length > 0) {
    return [...regionFlags];
  }
  if (!canPrompt()) {
    return [defaultRegion];
  }

  // Check the credentials work before asking anything else, and use them to find the account's regions.
  const credentials = resolveCredentialProvider(
    credentialSource,
    ROLE_SESSION_NAME,
  );
  const progress = new ProgressLine();
  progress.update(
    `Checking credentials (${describeCredentialSource(credentialSource)})…`,
  );
  try {
    const callerArn = await getCallerArn(credentials, defaultRegion);
    progress.succeed(`Authenticated as ${callerArn}`);
  } catch (err) {
    progress.fail(
      `Could not authenticate using ${describeCredentialSource(
        credentialSource,
      )}`,
    );
    throw usageError(errorMessage(err));
  }

  progress.update("Listing regions…");
  const availableRegions = await listEnabledRegions(
    credentials,
    defaultRegion,
  ).catch(() => []);
  progress.stop();

  if (availableRegions.length === 0) {
    return promptRegionsFreeform(defaultRegion);
  }
  return promptRegions(availableRegions, defaultRegion);
}

/**
 * Resolves one account from the flags, prompting for whatever they leave out when running in a terminal.
 */
export async function resolveAccount(
  flags: AccountFlags,
  awsConfig?: SharedConfigFiles,
): Promise<Account> {
  const credentialSource = await resolveCredentialSource(flags, awsConfig);
  const defaultRegion = defaultRegionFor(credentialSource, awsConfig);
  const regions = await resolveRegions(
    credentialSource,
    defaultRegion,
    flags.regions,
  );
  return { credentialSource, defaultRegion, regions };
}
