import t from "tap";
import type { Connector, Logger, ServiceModule } from "@infrascan/shared-types";
import * as scanModule from "./scan";

const ACCOUNT = "123456789012";
const REGIONS = ["us-east-1", "eu-west-1", "ap-south-1"];

const silentLogger: Logger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

// STS and EC2 are mocked out so the scan never reaches AWS.
const { default: Infrascan } = t.mockRequire<typeof import("./index")>(
  "./index",
  {
    "./scan": {
      ...scanModule,
      whoami: async () => ({ Account: ACCOUNT, $metadata: {} }),
      getAllRegions: async () => REGIONS,
    },
  },
);

function buildConnector(): Connector & { writes: string[] } {
  const writes: string[] = [];
  return {
    writes,
    onServiceScanCompleteCallback: async (_account, _region, service, fn) => {
      writes.push(`${service}:${fn}`);
    },
    resolveStateForServiceFunction: async () => [],
    getGlobalStateForServiceFunction: async () => [],
  } as Connector & { writes: string[] };
}

/**
 * A scanner whose getters record each call. `onGetter` runs inside each getter, so a test can abort mid-service.
 */
function buildScanner(
  key: string,
  callPerRegion: boolean,
  calls: string[],
  onGetter: (call: string) => void = () => {},
): ServiceModule<unknown, "aws"> {
  const getter =
    (name: string): ServiceModule<unknown, "aws">["getters"][number] =>
    async (_client, _connector, context) => {
      const call = `${key}.${name}@${context.region}`;
      calls.push(call);
      onGetter(call);
    };
  return {
    provider: "aws",
    service: key,
    key,
    callPerRegion,
    getClient: () => ({}),
    getters: [getter("first"), getter("second")],
  } as ServiceModule<unknown, "aws">;
}

const credentials = async () => ({ accessKeyId: "a", secretAccessKey: "b" });

t.test("performScan", async (t) => {
  t.test("scans every region when the signal is never aborted", async (t) => {
    const calls: string[] = [];
    const infrascan = new Infrascan();
    infrascan.registerScanner(buildScanner("Global", false, calls));
    infrascan.registerScanner(buildScanner("Regional", true, calls));
    const connector = buildConnector();

    const metadata = await infrascan.performScan(credentials, connector, {
      logger: silentLogger,
      signal: new AbortController().signal,
    });

    t.same(metadata.regions, REGIONS);
    t.equal(calls.length, 2 + 2 * REGIONS.length);
    t.same(connector.writes, ["IAM:roles"]);
  });

  t.test(
    "rejects without scanning when the signal is already aborted",
    async (t) => {
      const calls: string[] = [];
      const infrascan = new Infrascan();
      infrascan.registerScanner(buildScanner("Global", false, calls));

      await t.rejects(
        infrascan.performScan(credentials, buildConnector(), {
          logger: silentLogger,
          signal: AbortSignal.abort(),
        }),
        { name: "AbortError" },
      );
      t.same(calls, []);
    },
  );

  t.test(
    "stops after the running getter and saves nothing further",
    async (t) => {
      const calls: string[] = [];
      const controller = new AbortController();
      const events: string[] = [];
      const infrascan = new Infrascan();
      infrascan.registerScanner(buildScanner("Global", false, calls));
      infrascan.registerScanner(
        buildScanner("Regional", true, calls, (call) => {
          if (call === "Regional.first@eu-west-1") {
            controller.abort();
          }
        }),
      );
      const connector = buildConnector();

      await t.rejects(
        infrascan.performScan(credentials, connector, {
          logger: silentLogger,
          signal: controller.signal,
          onProgress: (event) => events.push(event.type),
        }),
        { name: "AbortError" },
      );

      t.same(calls, [
        "Global.first@us-east-1",
        "Global.second@us-east-1",
        "Regional.first@us-east-1",
        "Regional.second@us-east-1",
        "Regional.first@eu-west-1",
      ]);
      t.notOk(events.includes("account-complete"));
      t.same(connector.writes, [], "IAM roles are not saved");
    },
  );

  t.test("rejects with the reason given to abort", async (t) => {
    const reason = new Error("user cancelled");
    const infrascan = new Infrascan();
    infrascan.registerScanner(buildScanner("Global", false, []));

    await t.rejects(
      infrascan.performScan(credentials, buildConnector(), {
        logger: silentLogger,
        signal: AbortSignal.abort(reason),
      }),
      reason,
    );
  });
});

t.test("generateGraph", async (t) => {
  const metadata = {
    account: ACCOUNT,
    regions: REGIONS,
    defaultRegion: REGIONS[0],
  };

  t.test("serializes the graph when the signal is never aborted", async (t) => {
    const infrascan = new Infrascan();
    infrascan.registerScanner(buildScanner("Regional", true, []));

    const nodeCount = await infrascan.generateGraph(
      metadata,
      buildConnector(),
      (graph) => graph.nodes.length,
      { logger: silentLogger, signal: new AbortController().signal },
    );

    // One account node and one node per region.
    t.equal(nodeCount, 1 + REGIONS.length);
  });

  t.test("rejects without serializing once aborted", async (t) => {
    const controller = new AbortController();
    let serialized = false;
    const infrascan = new Infrascan();
    infrascan.registerScanner(buildScanner("Regional", true, []));
    infrascan.registerPlugin({
      id: "abort-after-first-region",
      event: "onRegionComplete",
      handler: () => controller.abort(),
    });

    await t.rejects(
      infrascan.generateGraph(
        metadata,
        buildConnector(),
        () => {
          serialized = true;
        },
        { logger: silentLogger, signal: controller.signal },
      ),
      { name: "AbortError" },
    );
    t.notOk(serialized);
  });
});
