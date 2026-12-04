import { test } from "tap";
import type Infrascan from "@infrascan/sdk";
import type { Logger, ScanMetadata } from "@infrascan/sdk";
import type { Connector } from "@infrascan/shared-types";
import type { Account } from "./accounts";
import { scanAccounts } from "./scan-accounts";
import type { ScanAccountsEvent } from "./scan-accounts";

const logger: Logger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

const connector = {} as Connector;

const accounts: Account[] = [
  {
    credentialSource: { kind: "profile", profile: "dev" },
    defaultRegion: "eu-west-1",
    regions: ["eu-west-1", "eu-central-1"],
  },
  {
    credentialSource: { kind: "profile", profile: "prod" },
    defaultRegion: "us-east-1",
  },
];

const metadataFor: Record<string, ScanMetadata> = {
  "eu-west-1": {
    account: "111111111111",
    regions: ["eu-west-1", "eu-central-1"],
    defaultRegion: "eu-west-1",
  },
  "us-east-1": {
    account: "222222222222",
    regions: ["us-east-1"],
    defaultRegion: "us-east-1",
  },
};

type PerformScanOptions = Parameters<Infrascan["performScan"]>[2];

/**
 * A client whose scans return canned metadata, keyed by default region, without calling AWS.
 */
function buildClient(onScan: (opts: PerformScanOptions) => void = () => {}) {
  const scans: PerformScanOptions[] = [];
  const client: Pick<Infrascan, "performScan"> = {
    performScan: async (_credentials, _connector, opts) => {
      scans.push(opts);
      onScan(opts);
      const metadata = metadataFor[opts?.defaultRegion as string];
      opts?.onProgress?.({
        type: "account-start",
        account: metadata.account,
        defaultRegion: metadata.defaultRegion,
      });
      return metadata;
    },
  };
  return { client, scans };
}

test("scans each account in turn", async (t) => {
  const { client, scans } = buildClient();
  const events: ScanAccountsEvent[] = [];
  const { signal } = new AbortController();

  const metadata = await scanAccounts(client, accounts, connector, {
    logger,
    signal,
    onProgress: (event) => events.push(event),
  });

  t.same(metadata, [metadataFor["eu-west-1"], metadataFor["us-east-1"]]);
  t.same(
    scans.map((opts) => ({
      regions: opts?.regions,
      defaultRegion: opts?.defaultRegion,
    })),
    [
      { regions: ["eu-west-1", "eu-central-1"], defaultRegion: "eu-west-1" },
      { regions: undefined, defaultRegion: "us-east-1" },
    ],
  );
  t.ok(
    scans.every((opts) => opts?.logger === logger && opts?.signal === signal),
    "passes the logger and signal to every scan",
  );
  t.same(
    events.map((event) => event.type),
    [
      "account-scan-start",
      "account-start",
      "account-scan-start",
      "account-start",
    ],
    "forwards the SDK's progress events",
  );
  t.match(events[0], {
    account: accounts[0],
    accountIndex: 0,
    accountCount: 2,
  });
  t.match(events[2], {
    account: accounts[1],
    accountIndex: 1,
    accountCount: 2,
  });
});

test("stops at the first account which fails", async (t) => {
  const failure = new Error("expired token");
  const { client, scans } = buildClient(() => {
    throw failure;
  });

  await t.rejects(
    scanAccounts(client, accounts, connector, { logger }),
    failure,
  );
  t.equal(scans.length, 1);
});

test("doesn't scan the next account once aborted", async (t) => {
  const controller = new AbortController();
  const { client, scans } = buildClient(() => controller.abort());

  await t.rejects(
    scanAccounts(client, accounts, connector, {
      logger,
      signal: controller.signal,
    }),
    { name: "AbortError" },
  );
  t.equal(scans.length, 1);
});

test("doesn't scan at all when already aborted", async (t) => {
  const { client, scans } = buildClient();

  await t.rejects(
    scanAccounts(client, accounts, connector, {
      logger,
      signal: AbortSignal.abort(),
    }),
    { name: "AbortError" },
  );
  t.same(scans, []);
});
