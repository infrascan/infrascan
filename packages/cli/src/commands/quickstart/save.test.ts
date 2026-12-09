import t from "tap";
import { LocalStore } from "../../store/local-store";
import type { Account } from "./account";
import { DEFAULT_ENVIRONMENT, sameAccounts, saveEnvironment } from "./save";

const prodAccount: Account = {
  credentialSource: { kind: "profile", profile: "prod-admin" },
  defaultRegion: "eu-west-1",
  regions: ["eu-west-1", "us-east-1"],
};
const otherAccount: Account = {
  credentialSource: { kind: "role", roleToAssume: "arn:aws:iam::1:role/r" },
  defaultRegion: "eu-west-1",
};

const offline = { interactive: false };

t.test("saves a new environment, named default without --env", async (t) => {
  const store = new LocalStore(t.testdir({}));
  t.same(await saveEnvironment(store, [prodAccount], offline), {
    name: DEFAULT_ENVIRONMENT,
    created: true,
  });
  t.same(await store.readEnvironment(DEFAULT_ENVIRONMENT), {
    name: DEFAULT_ENVIRONMENT,
    accounts: [{ profile: "prod-admin", regions: ["eu-west-1", "us-east-1"] }],
  });
});

t.test("reuses an environment with the same accounts", async (t) => {
  const store = new LocalStore(t.testdir({}));
  await saveEnvironment(store, [prodAccount], { ...offline, name: "prod" });
  const reordered = { ...prodAccount, regions: ["us-east-1", "eu-west-1"] };
  t.same(
    await saveEnvironment(store, [reordered], { ...offline, name: "prod" }),
    { name: "prod", created: false },
  );
});

t.test("never overwrites an environment with other accounts", async (t) => {
  const store = new LocalStore(t.testdir({}));
  await saveEnvironment(store, [prodAccount], { ...offline, name: "prod" });
  await t.rejects(
    saveEnvironment(store, [otherAccount], { ...offline, name: "prod" }),
    {
      name: "QuickstartUsageError",
      message: /already exists .* Name another with --env/,
    },
  );
  const kept = await store.readEnvironment("prod");
  t.same(kept?.accounts, [
    { profile: "prod-admin", regions: ["eu-west-1", "us-east-1"] },
  ]);
});

t.test(
  "refuses an invalid --env and a directory which is not a store",
  async (t) => {
    const dir = t.testdir({ home: { "notes.txt": "" } });
    await t.rejects(
      saveEnvironment(new LocalStore(dir), [prodAccount], {
        ...offline,
        name: "Prod",
      }),
      { name: "QuickstartUsageError", message: /not a valid environment name/ },
    );
    await t.rejects(
      saveEnvironment(new LocalStore(`${dir}/home`), [prodAccount], offline),
      { name: "QuickstartUsageError", message: /is not an Infrascan store/ },
    );
  },
);

t.test("sameAccounts compares credentials and regions", async (t) => {
  const a = [{ profile: "p", regions: ["b", "a"] }];
  t.ok(sameAccounts(a, [{ profile: "p", regions: ["a", "b"] }]));
  t.notOk(sameAccounts(a, [{ profile: "p", regions: ["a"] }]));
  t.notOk(sameAccounts(a, [{ profile: "q", regions: ["a", "b"] }]));
  t.notOk(sameAccounts(a, [...a, ...a]));
  t.ok(sameAccounts([{}], [{}]), "default credentials, every region");
  t.notOk(sameAccounts([{}], [{ regions: ["a"] }]));
});
