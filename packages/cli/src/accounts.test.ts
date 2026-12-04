import { beforeEach, test } from "tap";
import { accountsFromScanConfig, defaultRegionFor } from "./accounts";

const ENV_KEYS = [
  "AWS_REGION",
  "AWS_PROFILE",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
] as const;

// Each test starts with none of the AWS variables set, and they're restored afterwards.
beforeEach((t) => {
  const saved = Object.fromEntries(
    ENV_KEYS.map((key) => [key, process.env[key]]),
  );
  ENV_KEYS.forEach((key) => delete process.env[key]);
  t.teardown(() => {
    ENV_KEYS.forEach((key) => {
      if (saved[key] == null) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    });
  });
});

const awsConfig = {
  configFile: {
    dev: { region: "eu-west-1" },
    default: { region: "ap-south-1" },
  },
  credentialsFile: {},
};

test("defaultRegionFor", async (t) => {
  t.equal(
    defaultRegionFor({ kind: "profile", profile: "dev" }, awsConfig),
    "eu-west-1",
    "uses the profile's region",
  );
  t.equal(
    defaultRegionFor({ kind: "default" }, awsConfig),
    "ap-south-1",
    "uses the default profile's region without a profile",
  );
  t.equal(
    defaultRegionFor({ kind: "default" }),
    "us-east-1",
    "falls back to us-east-1",
  );
  process.env.AWS_REGION = "ca-central-1";
  t.equal(
    defaultRegionFor({ kind: "profile", profile: "dev" }, awsConfig),
    "ca-central-1",
    "prefers AWS_REGION",
  );
});

test("accountsFromScanConfig resolves each account's credentials and regions", async (t) => {
  process.env.AWS_ACCESS_KEY_ID = "id";
  process.env.AWS_SECRET_ACCESS_KEY = "secret";
  const accounts = accountsFromScanConfig(
    [
      { profile: "dev", regions: ["eu-west-1", "eu-central-1"] },
      {
        roleToAssume: "arn:aws:iam::123456789012:role/scan",
        defaultRegion: "us-west-2",
      },
      { credentialSource: "env" },
      {},
    ],
    awsConfig,
  );
  t.same(accounts, [
    {
      credentialSource: { kind: "profile", profile: "dev" },
      defaultRegion: "eu-west-1",
      regions: ["eu-west-1", "eu-central-1"],
    },
    {
      credentialSource: {
        kind: "role",
        roleToAssume: "arn:aws:iam::123456789012:role/scan",
      },
      defaultRegion: "us-west-2",
      regions: undefined,
    },
    {
      credentialSource: { kind: "env" },
      defaultRegion: "ap-south-1",
      regions: undefined,
    },
    {
      credentialSource: { kind: "default" },
      defaultRegion: "ap-south-1",
      regions: undefined,
    },
  ]);
});

test("accountsFromScanConfig replaces every account's regions with the override", async (t) => {
  const accounts = accountsFromScanConfig(
    [{ profile: "dev", regions: ["eu-west-1"] }, { profile: "prod" }],
    awsConfig,
    ["us-east-1"],
  );
  t.same(
    accounts.map(({ regions }) => regions),
    [["us-east-1"], ["us-east-1"]],
  );
});

test("accountsFromScanConfig keeps each account's regions when the override is empty", async (t) => {
  const [account] = accountsFromScanConfig(
    [{ profile: "dev", regions: ["eu-west-1"] }],
    awsConfig,
    [],
  );
  t.same(account.regions, ["eu-west-1"]);
});

test("accountsFromScanConfig rejects an environment with no accounts", async (t) => {
  t.throws(() => accountsFromScanConfig([]), {
    message: "The environment doesn't list any accounts.",
  });
});

test("accountsFromScanConfig names the account using unset environment credentials", async (t) => {
  t.throws(
    () =>
      accountsFromScanConfig([{ profile: "dev" }, { credentialSource: "env" }]),
    {
      message:
        "Account 2 uses environment credentials, but AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY aren't set.",
    },
  );
});
