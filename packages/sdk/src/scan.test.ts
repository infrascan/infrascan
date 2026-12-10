import t from "tap";
import { IAM } from "@aws-sdk/client-iam";
import { resolveClientRetryOptions } from "@infrascan/core";
import type {
  AwsContext,
  AwsRetryConfig,
  AwsRetryStrategy,
  ClientRetryConfig,
  Connector,
  ServiceModule,
} from "@infrascan/shared-types";
import {
  DEFAULT_RETRY_CONFIG,
  resolveRetryConfig,
  runInStreams,
  scanService,
} from "./scan";
import { IAMStorage } from "./aws/helpers/iam";

const credentials = async () => ({
  accessKeyId: "test",
  secretAccessKey: "test",
});

t.test("resolveRetryConfig", async (t) => {
  t.same(
    resolveRetryConfig({}),
    { retryMode: "adaptive", maxAttempts: 5 },
    "uses Infrascan's defaults when the environment sets nothing",
  );
  t.same(
    resolveRetryConfig({ AWS_RETRY_MODE: "standard" }),
    { retryMode: undefined, maxAttempts: 5 },
    "leaves the retry mode to the client when AWS_RETRY_MODE is set",
  );
  t.same(
    resolveRetryConfig({ AWS_MAX_ATTEMPTS: "10" }),
    { retryMode: "adaptive", maxAttempts: undefined },
    "leaves max attempts to the client when AWS_MAX_ATTEMPTS is set",
  );
});

t.test(
  "A client built with the default retry config throttles itself once AWS throttles it",
  async (t) => {
    const client = new IAM({
      credentials,
      region: "us-east-1",
      ...resolveClientRetryOptions(DEFAULT_RETRY_CONFIG),
    });
    const strategy = (await client.config.retryStrategy()) as any;
    t.equal(strategy.mode, "adaptive");
    t.equal(await client.config.maxAttempts(), 5);

    const throttle = Object.assign(new Error("Rate exceeded"), {
      name: "ThrottlingException",
      $metadata: { httpStatusCode: 400 },
    });
    const token = await strategy.acquireInitialRetryToken("");
    await strategy.refreshRetryTokenForRetry(token, {
      error: throttle,
      errorType: "THROTTLING",
    });
    t.ok(
      strategy.rateLimiter.enabled,
      "the client-side rate limiter turns on after a throttling error",
    );
  },
);

t.test(
  "scanService hands its retry config to the scanner's client builder",
  async (t) => {
    const context: AwsContext = {
      account: "0".repeat(12),
      region: "us-east-1",
    };
    const runScan = async (retryConfig?: ClientRetryConfig) => {
      const calls: unknown[][] = [];
      const scanner = {
        provider: "aws",
        service: "test",
        key: "Test",
        callPerRegion: true,
        getters: [],
        getClient: (...args: unknown[]) => {
          calls.push(args);
          return {};
        },
      } as unknown as ServiceModule<unknown, "aws">;
      await scanService(
        scanner,
        credentials,
        {} as Connector,
        new IAMStorage(),
        new IAM({ credentials, region: "us-east-1" }),
        context,
        retryConfig,
        console,
      );
      t.equal(calls.length, 1);
      t.equal(calls[0][1], context);
      return calls[0][2];
    };

    const settings: AwsRetryConfig = { retryMode: "standard", maxAttempts: 2 };
    t.equal(await runScan(settings), settings, "passes settings through");

    const strategy = (await new IAM({
      credentials,
      region: "us-east-1",
    }).config.retryStrategy()) as AwsRetryStrategy;
    t.equal(await runScan(strategy), strategy, "passes a strategy through");

    t.same(
      await runScan(undefined),
      resolveRetryConfig(),
      "defaults to the resolved retry config",
    );
  },
);

const sleep = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms);
  });

t.test("runInStreams", async (t) => {
  t.test("runs every item, no more than `streams` at once", async (t) => {
    let running = 0;
    let mostRunning = 0;
    const done: number[] = [];
    await runInStreams([1, 2, 3, 4, 5, 6, 7], 3, async (item) => {
      running += 1;
      mostRunning = Math.max(mostRunning, running);
      await sleep(5);
      running -= 1;
      done.push(item);
    });
    t.same(
      done.sort((a, b) => a - b),
      [1, 2, 3, 4, 5, 6, 7],
    );
    t.equal(mostRunning, 3);
  });

  t.test("a slow item only holds up its own stream", async (t) => {
    const finished: string[] = [];
    await runInStreams(["slow", "a", "b", "c"], 2, async (item) => {
      await sleep(item === "slow" ? 60 : 5);
      finished.push(item);
    });
    t.same(finished, ["a", "b", "c", "slow"]);
  });

  t.test(
    "after a failure, starts nothing new and throws once the rest finish",
    async (t) => {
      const started: string[] = [];
      const finished: string[] = [];
      const failure = new Error("boom");
      await t.rejects(
        runInStreams(["fail", "slow", "never"], 2, async (item) => {
          started.push(item);
          if (item === "fail") {
            throw failure;
          }
          await sleep(20);
          finished.push(item);
        }),
        failure,
      );
      t.same(started, ["fail", "slow"]);
      t.same(finished, ["slow"], "waits for items already in progress");
    },
  );

  t.test("refuses a stream count below one or not whole", async (t) => {
    const work = async () => {};
    await t.rejects(runInStreams([1], 0, work), /at least 1, got 0/);
    await t.rejects(runInStreams([1], 1.5, work), /at least 1, got 1.5/);
  });
});
