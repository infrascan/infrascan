import t from "tap";
import type { AwsRetryStrategy } from "@infrascan/shared-types";
import { resolveClientRetryOptions } from "./retry";

const strategyV2 = {
  mode: "adaptive",
  acquireInitialRetryToken: async () => ({}),
  refreshRetryTokenForRetry: async () => ({}),
  recordSuccess: () => {},
} as unknown as AwsRetryStrategy;

const legacyStrategy = {
  mode: "standard",
  retry: async () => ({}),
} as unknown as AwsRetryStrategy;

t.test("resolveClientRetryOptions", async (t) => {
  t.same(resolveClientRetryOptions(), {}, "nothing given, nothing set");
  t.same(
    resolveClientRetryOptions({ retryMode: "adaptive", maxAttempts: 5 }),
    { retryMode: "adaptive", maxAttempts: 5 },
    "settings become retryMode and maxAttempts",
  );
  t.same(
    resolveClientRetryOptions({ maxAttempts: 3 }),
    { maxAttempts: 3 },
    "unset settings are left out, for the client to resolve",
  );
  t.same(resolveClientRetryOptions({}), {}, "an empty config sets nothing");

  const fromV2 = resolveClientRetryOptions(strategyV2);
  t.equal(fromV2.retryStrategy, strategyV2, "a strategy is passed as is");
  t.same(Object.keys(fromV2), ["retryStrategy"]);

  t.equal(
    resolveClientRetryOptions(legacyStrategy).retryStrategy,
    legacyStrategy,
    "a legacy strategy is recognised by retry()",
  );
});
