import type Infrascan from "@infrascan/sdk";
import type { Logger, ScanMetadata, ScanProgressEvent } from "@infrascan/sdk";
import type { Connector } from "@infrascan/shared-types";
import type { Account } from "./accounts";
import { resolveCredentialProvider } from "./credentials";

/**
 * The SDK's {@link ScanProgressEvent}s, with an event marking where each account's scan starts.
 */
export type ScanAccountsEvent =
  | ScanProgressEvent
  | {
      /** Emitted before the account's credentials are used, so its id isn't known yet. */
      type: "account-scan-start";
      account: Account;
      accountIndex: number;
      accountCount: number;
    };

export type ScanAccountsOptions = {
  /**
   * Receives everything the SDK and scanners log. Required, so nothing reaches stdout: the SDK falls back to
   * `console`, and stdout may be carrying a protocol or a progress display.
   */
  logger: Logger;
  onProgress?: (event: ScanAccountsEvent) => void;
  /** Stops the scan at its next step, rejecting with the signal's reason. */
  signal?: AbortSignal;
  /** Session name used when assuming an account's role. */
  roleSessionName?: string;
};

/**
 * Scans each account in turn into `connector`, returning one {@link ScanMetadata} per account, in order. Pass the
 * result to `generateGraph` with whichever serializer you need.
 *
 * Accounts are scanned one at a time, so progress reads in order and one scan has the API rate limits to itself.
 * The first failure rejects, leaving whatever state was already written in `connector`.
 */
export async function scanAccounts(
  client: Pick<Infrascan, "performScan">,
  accounts: Account[],
  connector: Connector,
  {
    logger,
    onProgress = () => {},
    signal,
    roleSessionName,
  }: ScanAccountsOptions,
): Promise<ScanMetadata[]> {
  const metadata: ScanMetadata[] = [];
  for (const [accountIndex, account] of accounts.entries()) {
    signal?.throwIfAborted();
    onProgress({
      type: "account-scan-start",
      account,
      accountIndex,
      accountCount: accounts.length,
    });
    const { credentialSource, defaultRegion, regions } = account;
    metadata.push(
      await client.performScan(
        resolveCredentialProvider(credentialSource, roleSessionName),
        connector,
        { regions, defaultRegion, logger, signal, onProgress },
      ),
    );
  }
  return metadata;
}
