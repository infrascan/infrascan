import t from "tap";
import { isThrottlingError, withThrottleRecovery } from "./throttling";

const throttle = () =>
  Object.assign(new Error("Rate exceeded"), {
    name: "ThrottlingException",
    $metadata: { httpStatusCode: 400 },
  });

const silentLogger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
};

t.test("isThrottlingError", async (t) => {
  t.ok(isThrottlingError(throttle()), "matches a throttling error name");
  t.ok(
    isThrottlingError({ name: "Other", $metadata: { httpStatusCode: 429 } }),
    "matches a 429",
  );
  t.ok(
    isThrottlingError({ name: "Other", $retryable: { throttling: true } }),
    "matches the throttling retry trait",
  );
  t.notOk(
    isThrottlingError(
      Object.assign(new Error("denied"), { name: "AccessDeniedException" }),
    ),
    "ignores other errors",
  );
  t.notOk(isThrottlingError(undefined));
  t.notOk(isThrottlingError("ThrottlingException"));
});

t.test("withThrottleRecovery", async (t) => {
  t.test("returns the first successful result without waiting", async (t) => {
    const sleeps: number[] = [];
    const result = await withThrottleRecovery(async () => "ok", {
      label: "test",
      logger: silentLogger,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    t.equal(result, "ok");
    t.same(sleeps, []);
  });

  t.test("waits and tries again while throttled", async (t) => {
    const sleeps: number[] = [];
    const warnings: unknown[][] = [];
    let calls = 0;
    const result = await withThrottleRecovery(
      async () => {
        calls += 1;
        if (calls < 3) throw throttle();
        return "ok";
      },
      {
        label: "lambda:GetFunction in us-east-1",
        logger: { ...silentLogger, warn: (...args) => warnings.push(args) },
        delaysMs: [10, 20, 30],
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );
    t.equal(result, "ok");
    t.equal(calls, 3);
    t.same(sleeps, [10, 20]);
    t.equal(warnings.length, 2);
    t.match(String(warnings[0][0]), /lambda:GetFunction in us-east-1/);
  });

  t.test("throws the throttling error once every delay is used", async (t) => {
    let calls = 0;
    const err = throttle();
    await t.rejects(
      withThrottleRecovery(
        async () => {
          calls += 1;
          throw err;
        },
        {
          label: "test",
          logger: silentLogger,
          delaysMs: [1, 1],
          sleep: async () => {},
        },
      ),
      err,
    );
    t.equal(calls, 3, "the first call plus one per delay");
  });

  t.test("throws other errors straight away", async (t) => {
    let calls = 0;
    const err = Object.assign(new Error("denied"), {
      name: "AccessDeniedException",
    });
    await t.rejects(
      withThrottleRecovery(
        async () => {
          calls += 1;
          throw err;
        },
        { label: "test", logger: silentLogger, sleep: async () => {} },
      ),
      err,
    );
    t.equal(calls, 1);
  });
});
