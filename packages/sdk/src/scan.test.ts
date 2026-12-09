import t from "tap";
import { IAM } from "@aws-sdk/client-iam";
import type {
  AwsContext,
  AwsRetryConfig,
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
      ...DEFAULT_RETRY_CONFIG,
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
  "scanService hands the retry settings to the scanner's client builder",
  async (t) => {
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
    const context: AwsContext = {
      account: "0".repeat(12),
      region: "us-east-1",
    };
    const retryConfig: AwsRetryConfig = {
      retryMode: "standard",
      maxAttempts: 2,
    };

    await scanService(
      scanner,
      credentials,
      {} as Connector,
      new IAMStorage(),
      new IAM({ credentials, region: "us-east-1" }),
      context,
      undefined,
      console,
      retryConfig,
    );

    t.equal(calls.length, 1);
    t.equal(calls[0][1], context);
    t.equal(calls[0][2], undefined, "builds no strategy object of its own");
    t.equal(calls[0][3], retryConfig);
  },
);
