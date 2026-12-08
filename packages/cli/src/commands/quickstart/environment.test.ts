import t from "tap";
import { LocalStore } from "../../store/local-store";
import { hasCredentialFlags, readSavedEnvironment } from "./environment";

const noFlags = { regions: [] };

async function storeWith(
  dir: string,
  accounts: Parameters<LocalStore["createEnvironment"]>[0]["accounts"],
): Promise<LocalStore> {
  const store = new LocalStore(dir);
  await store.createEnvironment({ name: "prod", accounts });
  return store;
}

t.test("reads a saved environment's accounts", async (t) => {
  const store = await storeWith(t.testdir({}), [
    {
      profile: "prod-admin",
      regions: ["eu-west-1"],
      defaultRegion: "eu-west-1",
    },
    { roleToAssume: "arn:aws:iam::1:role/r", defaultRegion: "us-east-1" },
  ]);
  t.same(await readSavedEnvironment(store, "prod", noFlags), [
    {
      credentialSource: { kind: "profile", profile: "prod-admin" },
      defaultRegion: "eu-west-1",
      regions: ["eu-west-1"],
    },
    {
      credentialSource: { kind: "role", roleToAssume: "arn:aws:iam::1:role/r" },
      defaultRegion: "us-east-1",
      regions: undefined,
    },
  ]);
});

t.test("--region replaces every account's regions", async (t) => {
  const store = await storeWith(t.testdir({}), [
    {
      profile: "prod-admin",
      regions: ["eu-west-1"],
      defaultRegion: "eu-west-1",
    },
  ]);
  const [account] =
    (await readSavedEnvironment(store, "prod", {
      regions: ["us-west-2", "ap-southeast-2"],
    })) ?? [];
  t.same(account.regions, ["us-west-2", "ap-southeast-2"]);
  t.same(
    (await store.readEnvironment("prod"))?.accounts[0].regions,
    ["eu-west-1"],
    "the saved regions are left as they are",
  );
});

t.test("is undefined for an environment which isn't saved", async (t) => {
  t.equal(
    await readSavedEnvironment(new LocalStore(t.testdir({})), "prod", noFlags),
    undefined,
  );
  const store = await storeWith(t.testdir({}), [{ profile: "prod-admin" }]);
  t.equal(await readSavedEnvironment(store, "staging", noFlags), undefined);
});

t.test(
  "refuses an environment without accounts or a broken store",
  async (t) => {
    const store = await storeWith(t.testdir({}), []);
    await t.rejects(readSavedEnvironment(store, "prod", noFlags), {
      name: "QuickstartUsageError",
      message: /doesn't list any accounts/,
    });
    const dir = t.testdir({ "notes.txt": "" });
    await t.rejects(
      readSavedEnvironment(new LocalStore(dir), "prod", noFlags),
      {
        name: "QuickstartUsageError",
        message: /is not an Infrascan store/,
      },
    );
  },
);

t.test("hasCredentialFlags", async (t) => {
  t.notOk(hasCredentialFlags(noFlags));
  t.notOk(hasCredentialFlags({ regions: ["eu-west-1"] }));
  t.ok(hasCredentialFlags({ ...noFlags, profile: "p" }));
  t.ok(hasCredentialFlags({ ...noFlags, roleToAssume: "arn" }));
  t.ok(hasCredentialFlags({ ...noFlags, credentialSource: "default" }));
});
