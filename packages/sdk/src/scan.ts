import { EC2 } from "@aws-sdk/client-ec2";
import { GetCallerIdentityCommandOutput, STS } from "@aws-sdk/client-sts";
import { IAM } from "@aws-sdk/client-iam";

import type { AwsCredentialIdentityProvider } from "@aws-sdk/types";
import type {
  AwsContext,
  AwsRetryConfig,
  ClientRetryConfig,
  Connector,
  ServiceModule,
  Logger,
} from "@infrascan/shared-types";
import {
  resolveClientRetryOptions,
  withThrottleRecovery,
} from "@infrascan/core";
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
  const isProviderFactory = isCredentialProviderFactory(provider);
  if (isProviderFactory) {
    return provider(region);
  }
  return provider;
}

/**
 * Infrascan's retry defaults. Scans make many calls in a row, often one per resource, so they use adaptive retries,
 * whose client-side rate limiter slows calls down once an API starts throttling, and allow more attempts than the
 * AWS SDK's default of 3.
 */
export const DEFAULT_RETRY_CONFIG = {
  retryMode: "adaptive",
  maxAttempts: 5,
} as const satisfies AwsRetryConfig;

/**
 * The retry settings to build every AWS client with. Each setting given in the environment (`AWS_RETRY_MODE`,
 * `AWS_MAX_ATTEMPTS`) is left unset here, so the client reads it from there itself; Infrascan's default applies
 * otherwise.
 */
export function resolveRetryConfig(
  env: NodeJS.ProcessEnv = process.env,
): AwsRetryConfig {
  return {
    retryMode: env.AWS_RETRY_MODE ? undefined : DEFAULT_RETRY_CONFIG.retryMode,
    maxAttempts: env.AWS_MAX_ATTEMPTS
      ? undefined
      : DEFAULT_RETRY_CONFIG.maxAttempts,
  };
}

// Rather than relying on an account id being supplied, we fetch it from STS before scanning.
export async function whoami(
  credentials: AwsCredentialIdentityProvider,
  region: string,
  retryConfig: ClientRetryConfig = resolveRetryConfig(),
): Promise<GetCallerIdentityCommandOutput> {
  const stsClient = new STS({
    credentials,
    region,
    ...resolveClientRetryOptions(retryConfig),
  });
  return stsClient.getCallerIdentity({});
}

// Resolves the regions to scan: every region enabled for the account, narrowed to `regionFilter` when given.
// Without `AllRegions`, EC2 only lists enabled regions (those needing no opt-in, plus opt-in regions the
// account has opted into). Calls to any other region fail, so they're left out even when asked for.
export async function getAllRegions(
  credentials: AwsCredentialIdentityProvider,
  region: string,
  regionFilter?: string[],
  retryConfig: ClientRetryConfig = resolveRetryConfig(),
): Promise<string[]> {
  const ec2Client = new EC2({
    region,
    credentials,
    ...resolveClientRetryOptions(retryConfig),
  });
  const { Regions } = await ec2Client.describeRegions({});
  const awsRegions =
    Regions?.map(({ RegionName }) => RegionName as string) ?? [];
  if (regionFilter != null) {
    return awsRegions.filter((awsRegion) => regionFilter.includes(awsRegion));
  }
  return awsRegions;
}

/**
 * How much of a scan runs at once. `service` is the number of services scanned at the same time within an account.
 */
export type ScanParallelism = {
  service: number;
};

/**
 * Scans one service at a time unless told otherwise.
 */
export const DEFAULT_PARALLELISM = {
  service: 1,
} as const satisfies ScanParallelism;

/**
 * Runs `work` on every item, in `streams` streams at once. A stream takes the next item once its current one is done,
 * so a slow item only holds up its own stream.
 *
 * Once an item fails, no stream starts another. The first failure is thrown once the items in progress have finished.
 */
export async function runInStreams<T>(
  items: T[],
  streams: number,
  work: (item: T) => Promise<void>,
): Promise<void> {
  if (!Number.isInteger(streams) || streams < 1) {
    throw new Error(
      `Parallelism must be a whole number of at least 1, got ${streams}.`,
    );
  }
  const queue = [...items];
  const runStream = async () => {
    while (queue.length > 0) {
      const item = queue.shift() as T;
      try {
        await work(item);
      } catch (err) {
        queue.length = 0;
        throw err;
      }
    }
  };
  const results = await Promise.allSettled(
    Array.from({ length: streams }, runStream),
  );
  const failure = results.find(
    (result): result is PromiseRejectedResult => result.status === "rejected",
  );
  if (failure != null) {
    throw failure.reason;
  }
}

/**
 * Progress events emitted during {@link Infrascan.performScan}. Useful for rendering scan progress.
 *
 * Services are scanned in parallel streams (see {@link ScanParallelism}), so events from different services
 * interleave. A global service (`scope: "global"`) is scanned once; a regional service scans each region in turn.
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

export async function scanService(
  serviceScanner: ServiceModule<unknown, "aws">,
  credentials: AwsCredentialIdentityProvider,
  connector: Connector,
  iamStorage: IAMStorage,
  iamClient: IAM,
  context: AwsContext,
  retryConfig: ClientRetryConfig = resolveRetryConfig(),
  logger: Logger = console,
): Promise<void> {
  const serviceClient = serviceScanner.getClient(
    credentials,
    context,
    retryConfig,
  );
  for (const scannerFn of serviceScanner.getters) {
    await scannerFn(serviceClient, connector, context, logger);
  }
  if (serviceScanner.getIamRoles != null) {
    const iamRoles = await serviceScanner.getIamRoles(connector);
    for (const { roleArn } of iamRoles) {
      // A role is only stored once all its calls succeed, so a throttled role is scanned again from the start.
      await withThrottleRecovery(
        () => scanIamRole(iamStorage, iamClient, roleArn),
        { label: `iam role ${roleArn}`, logger },
      ).catch((err) => {
        logger.error(
          "An error occurred while scanning role:",
          roleArn,
          err instanceof Error ? err.message : err,
        );
      });
    }
  }
}
