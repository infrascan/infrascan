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
import { DEFAULT_RETRY_CONFIG, resolveRetryConfig, scanService } from "./scan";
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
