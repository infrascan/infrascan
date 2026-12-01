import { EC2 } from "@aws-sdk/client-ec2";
import { GetCallerIdentityCommandOutput, STS } from "@aws-sdk/client-sts";
import { IAM } from "@aws-sdk/client-iam";
import { AdaptiveRetryStrategy } from "@smithy/util-retry";

import type {
  AwsCredentialIdentityProvider,
  RetryStrategy,
} from "@aws-sdk/types";
import type {
  AwsContext,
  Connector,
  ServiceModule,
  Logger,
} from "@infrascan/shared-types";
import { IAMStorage, scanIamRole } from "./aws/helpers/iam";

export type CredentialProviderFactory = (
  region: string,
) => AwsCredentialIdentityProvider | Promise<AwsCredentialIdentityProvider>;

export type ScanCredentialProvider =
  | AwsCredentialIdentityProvider
  | CredentialProviderFactory;

function isCredentialProviderFactory(
  provider: ScanCredentialProvider,
): provider is CredentialProviderFactory {
  return typeof provider === "function";
}

/**
 * In cases where the AWS config file isn't present to define a default region, the client SDKs will throw
 * a Region in Missing error. Supporting a credential provider factory allows the region to be provided when using STS internally.
 */
export async function resolveCredentialsFromProvider(
  provider: ScanCredentialProvider,
  region: string,
): Promise<AwsCredentialIdentityProvider> {
  if (isCredentialProviderFactory(provider)) {
    return provider(region);
  }
  return provider;
}

// Rather than relying on an account id being supplied, we fetch it from STS before scanning.
export async function whoami(
  credentials: AwsCredentialIdentityProvider,
  region: string,
): Promise<GetCallerIdentityCommandOutput> {
  const stsClient = new STS({
    credentials,
    region,
  });
  return stsClient.getCallerIdentity({});
}

// Resolves the regions to scan from the EC2 API: every region enabled for the account, narrowed to
// `regionFilter` when given. Enabled regions are those that need no opt-in, plus opt-in regions the
// account has opted into. Calls to a region that isn't enabled fail, so those regions are left out even
// when they're asked for explicitly.
export async function getAllRegions(
  credentials: AwsCredentialIdentityProvider,
  region: string,
  regionFilter?: string[],
): Promise<string[]> {
  const ec2Client = new EC2({ region, credentials });
  const { Regions } = await ec2Client.describeRegions({
    AllRegions: true,
    Filters: [
      { Name: "opt-in-status", Values: ["opt-in-not-required", "opted-in"] },
    ],
  });
  const awsRegions =
    Regions?.map(({ RegionName }) => RegionName as string) ?? [];
  if (regionFilter != null) {
    return awsRegions.filter((awsRegion) => regionFilter.includes(awsRegion));
  }
  return awsRegions;
}

/**
 * Progress events emitted during {@link Infrascan.performScan}. Useful for rendering scan progress.
 *
 * Global services are scanned first (`scope: "global"`), followed by each regional service in each region.
 */
export type ScanProgressEvent =
  | {
      type: "account-start";
      account: string;
      defaultRegion: string;
    }
  | {
      type: "regions-resolved";
      account: string;
      regions: string[];
    }
  | {
      type: "service-start" | "service-complete";
      scope: "global";
      account: string;
      region: string;
      service: string;
      serviceIndex: number;
      serviceCount: number;
    }
  | {
      type: "service-start" | "service-complete";
      scope: "regional";
      account: string;
      region: string;
      service: string;
      serviceIndex: number;
      serviceCount: number;
      regionIndex: number;
      regionCount: number;
    }
  | {
      type: "account-complete";
      account: string;
      regions: string[];
    };

export type ScanProgressListener = (event: ScanProgressEvent) => void;

/**
 * Returned type from a call to perform scan
 */
export type ScanMetadata = {
  /**
   * The account ID scanned
   */
  account: string;
  /**
   * The regions scanned
   */
  regions: string[];
  /**
   * The region considered as default for the scan. Used to scrape state for global services.
   */
  defaultRegion: string;
};

export async function scanService(
  serviceScanner: ServiceModule<unknown, "aws">,
  credentials: AwsCredentialIdentityProvider,
  connector: Connector,
  iamStorage: IAMStorage,
  iamClient: IAM,
  context: AwsContext,
  retryStrategy?: RetryStrategy,
  logger: Logger = console,
): Promise<void> {
  const serviceClient = serviceScanner.getClient(
    credentials,
    context,
    retryStrategy ?? new AdaptiveRetryStrategy(async () => 5),
  );
  for (const scannerFn of serviceScanner.getters) {
    await scannerFn(serviceClient, connector, context, logger);
  }
  if (serviceScanner.getIamRoles != null) {
    const iamRoles = await serviceScanner.getIamRoles(connector);
    for (const { roleArn } of iamRoles) {
      await scanIamRole(iamStorage, iamClient, roleArn).catch((err) => {
        logger.error(
          "An error occurred while scanning role:",
          roleArn,
          err instanceof Error ? err.message : err,
        );
      });
    }
  }
}
