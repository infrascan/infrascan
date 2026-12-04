import { test } from "tap";
import Infrascan from "@infrascan/sdk";
import type { Logger, ScanMetadata } from "@infrascan/sdk";
import type { Connector } from "@infrascan/shared-types";
import type { Account } from "./accounts";
import { scanEnvironment } from "./pipeline";
import type { ScanEnvironmentEvent } from "./pipeline";

const logger: Logger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

// Holds no state, so the graph has only the account and region nodes the SDK adds itself.
const connector = {
  onServiceScanCompleteCallback: async () => {},
  resolveStateForServiceFunction: async () => [],
  getGlobalStateForServiceFunction: async () => [],
} as unknown as Connector;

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
 * An SDK client whose scans return canned metadata without calling AWS. Graphs are built by the real SDK.
 */
function buildClient(
  onScan: (opts: PerformScanOptions) => void = () => {},
): Infrascan & { scans: PerformScanOptions[] } {
  const client = new Infrascan() as Infrascan & { scans: PerformScanOptions[] };
  client.scans = [];
  client.performScan = async (_credentials, _connector, opts) => {
    client.scans.push(opts);
    onScan(opts);
    opts?.onProgress?.({
      type: "account-start",
      account: metadataFor[opts.defaultRegion as string].account,
      defaultRegion: opts.defaultRegion as string,
    });
    return metadataFor[opts?.defaultRegion as string];
  };
  return client;
}

test("scans each account in turn, then graphs them together", async (t) => {
  const client = buildClient();
  const events: ScanEnvironmentEvent[] = [];
  const { signal } = new AbortController();

  const result = await scanEnvironment(client, accounts, connector, {
    logger,
    signal,
    onProgress: (event) => events.push(event),
  });

  t.same(
    client.scans.map((opts) => ({
      regions: opts?.regions,
      defaultRegion: opts?.defaultRegion,
    })),
    [
      { regions: ["eu-west-1", "eu-central-1"], defaultRegion: "eu-west-1" },
      { regions: undefined, defaultRegion: "us-east-1" },
    ],
  );
  t.ok(
    client.scans.every(
      (opts) => opts?.logger === logger && opts?.signal === signal,
    ),
    "passes the logger and signal to every scan",
  );

  t.same(result.metadata, [metadataFor["eu-west-1"], metadataFor["us-east-1"]]);
  // Two account nodes and three region nodes.
  t.equal(result.informational.nodes.length, 5);
  t.ok(Array.isArray(result.visual), "builds the visual graph too");

  t.same(
    events.map((event) => event.type),
    [
      "account-scan-start",
      "account-start",
      "account-scan-start",
      "account-start",
      "scan-complete",
      "graph-start",
      "graph-complete",
    ],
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
  t.same(events.at(-1), { type: "graph-complete", nodeCount: 5, edgeCount: 0 });
});

test("stops at the first account which fails", async (t) => {
  const failure = new Error("expired token");
  const client = buildClient(() => {
    throw failure;
  });
  const events: string[] = [];

  await t.rejects(
    scanEnvironment(client, accounts, connector, {
      logger,
      onProgress: (event) => events.push(event.type),
    }),
    failure,
  );
  t.equal(client.scans.length, 1);
  t.same(events, ["account-scan-start"]);
});

test("doesn't scan the next account once aborted", async (t) => {
  const controller = new AbortController();
  const client = buildClient(() => controller.abort());

  await t.rejects(
    scanEnvironment(client, accounts, connector, {
      logger,
      signal: controller.signal,
    }),
    { name: "AbortError" },
  );
  t.equal(client.scans.length, 1);
});

test("doesn't scan at all when already aborted", async (t) => {
  const client = buildClient();

  await t.rejects(
    scanEnvironment(client, accounts, connector, {
      logger,
      signal: AbortSignal.abort(),
    }),
    { name: "AbortError" },
  );
  t.same(client.scans, []);
});
