import t from "tap";
import { createServer } from "http";
import type { AddressInfo } from "net";
import type {
  AwsContext,
  Connector,
  ServiceModule,
} from "@infrascan/shared-types";
import Infrascan from "./index";
import type { ScanProgressEvent } from "./index";

const ACCOUNT = "123456789012";
const REGIONS = ["us-east-1", "eu-west-1"];

// Answers the only AWS calls performScan makes itself: STS GetCallerIdentity and EC2 DescribeRegions.
const fakeAws = createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => {
    body += chunk;
  });
  req.on("end", () => {
    res.setHeader("content-type", "text/xml");
    if (body.includes("Action=GetCallerIdentity")) {
      res.end(
        `<GetCallerIdentityResponse><GetCallerIdentityResult><Account>${ACCOUNT}</Account></GetCallerIdentityResult></GetCallerIdentityResponse>`,
      );
    } else {
      const items = REGIONS.map(
        (region) => `<item><regionName>${region}</regionName></item>`,
      ).join("");
      res.end(
        `<DescribeRegionsResponse><regionInfo>${items}</regionInfo></DescribeRegionsResponse>`,
      );
    }
  });
});

const credentials = async () => ({
  accessKeyId: "test",
  secretAccessKey: "test",
});

const connector = {
  onServiceScanCompleteCallback: async () => {},
} as unknown as Connector;

const sleep = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms);
  });

type Call = { service: string; region: string; finishedAt: number };

/**
 * A scanner whose one getter waits `ms`, then records which region it scanned. `running` tracks how many
 * getters are in progress at once across every scanner made by the same {@link buildScanners} call.
 */
function buildScanners() {
  const calls: Call[] = [];
  let running = 0;
  let mostRunning = 0;
  const scanner = (
    service: string,
    ms: number,
    callPerRegion = true,
  ): ServiceModule<unknown, "aws"> =>
    ({
      provider: "aws",
      service,
      key: service,
      callPerRegion,
      getClient: () => ({}),
      getters: [
        async (_client: unknown, _connector: Connector, ctx: AwsContext) => {
          running += 1;
          mostRunning = Math.max(mostRunning, running);
          await sleep(ms);
          running -= 1;
          calls.push({ service, region: ctx.region, finishedAt: Date.now() });
        },
      ],
    } as unknown as ServiceModule<unknown, "aws">);
  return { calls, scanner, mostRunning: () => mostRunning };
}

t.before(async () => {
  await new Promise<void>((done) => {
    fakeAws.listen(0, "127.0.0.1", done);
  });
  const { port } = fakeAws.address() as AddressInfo;
  process.env.AWS_ENDPOINT_URL = `http://127.0.0.1:${port}`;
});

t.teardown(() => {
  delete process.env.AWS_ENDPOINT_URL;
  fakeAws.close();
});

t.test("performScan scans one service at a time by default", async (t) => {
  const { calls, scanner, mostRunning } = buildScanners();
  const infrascan = new Infrascan();
  infrascan.registerScanner(scanner("a", 5));
  infrascan.registerScanner(scanner("b", 5));
  infrascan.registerScanner(scanner("global", 5, false));

  const metadata = await infrascan.performScan(credentials, connector, {
    logger: { debug() {}, info() {}, warn() {}, error() {} },
  });

  t.same(metadata, {
    account: ACCOUNT,
    regions: REGIONS,
    defaultRegion: "us-east-1",
  });
  t.equal(mostRunning(), 1);
  t.same(
    calls.map(({ service, region }) => `${service}:${region}`),
    [
      "global:us-east-1",
      "a:us-east-1",
      "a:eu-west-1",
      "b:us-east-1",
      "b:eu-west-1",
    ],
    "a global service is scanned once in the default region, a regional one in every region",
  );
});

t.test(
  "performScan with service parallelism: a slow service only holds up its own stream",
  async (t) => {
    const { calls, scanner, mostRunning } = buildScanners();
    const infrascan = new Infrascan();
    infrascan.registerScanner(scanner("slow", 60));
    infrascan.registerScanner(scanner("fast1", 5));
    infrascan.registerScanner(scanner("fast2", 5));
    infrascan.registerScanner(scanner("fast3", 5, false));

    const events: ScanProgressEvent[] = [];
    await infrascan.performScan(credentials, connector, {
      parallelism: { service: 2 },
      logger: { debug() {}, info() {}, warn() {}, error() {} },
      onProgress: (event) => events.push(event),
    });

    t.equal(mostRunning(), 2, "two services are scanned at once");

    const slowDone = Math.min(
      ...calls
        .filter(({ service }) => service === "slow")
        .map((c) => c.finishedAt),
    );
    t.ok(
      calls
        .filter(({ service }) => service !== "slow")
        .every(({ finishedAt }) => finishedAt <= slowDone),
      "every other service finishes in every region before the slow one finishes its first",
    );

    for (const service of ["slow", "fast1", "fast2"]) {
      t.same(
        calls.filter((c) => c.service === service).map((c) => c.region),
        REGIONS,
        `${service} scans each region in turn, with that region in its context`,
      );
    }

    const starts = events.filter((e) => e.type === "service-start").length;
    const completes = events.filter(
      (e) => e.type === "service-complete",
    ).length;
    t.equal(starts, 7, "a start event per service and region");
    t.equal(completes, 7, "a complete event per service and region");
    t.equal(events.at(-1)?.type, "account-complete");
  },
);
