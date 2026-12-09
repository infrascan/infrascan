import t from "tap";
import { LocalStore } from "../../store/local-store";
import { hasCredentialFlags, readSavedEnvironment } from "./environment";

const noFlags = { regions: [] };
const prod = { environment: "prod", flags: noFlags };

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
  t.same(await readSavedEnvironment(store, prod), [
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
  const accounts = await readSavedEnvironment(store, {
    environment: "prod",
    flags: { regions: ["us-west-2", "ap-southeast-2"] },
  });
  const [account] = accounts ?? [];
  t.same(account.regions, ["us-west-2", "ap-southeast-2"]);
  const saved = await store.readEnvironment("prod");
  t.same(
    saved?.accounts[0].regions,
    ["eu-west-1"],
    "the saved regions are left as they are",
  );
});

t.test("is undefined when quickstart should set the accounts up", async (t) => {
  const store = await storeWith(t.testdir({}), [{ profile: "prod-admin" }]);
  t.equal(
    await readSavedEnvironment(store, { flags: noFlags }),
    undefined,
    "no --env",
  );
  t.equal(
    await readSavedEnvironment(store, { ...prod, environment: "staging" }),
    undefined,
    "an environment which isn't saved",
  );
  t.equal(
    await readSavedEnvironment(new LocalStore(t.testdir({})), prod),
    undefined,
    "a store which doesn't exist yet",
  );
  t.equal(
    await readSavedEnvironment(store, { ...prod, config: "env.json" }),
    undefined,
    "--config",
  );
  t.equal(
    await readSavedEnvironment(store, {
      ...prod,
      flags: { regions: [], profile: "staging-admin" },
    }),
    undefined,
    "credential flags",
  );
});

t.test(
  "refuses an invalid --env, an environment without accounts and a broken store",
  async (t) => {
    const store = await storeWith(t.testdir({}), []);
    await t.rejects(
      readSavedEnvironment(store, { ...prod, environment: "Prod" }),
      { name: "QuickstartUsageError", message: /not a valid environment name/ },
    );
    await t.rejects(readSavedEnvironment(store, prod), {
      name: "QuickstartUsageError",
      message: /The environment prod in .* doesn't list any accounts/,
    });
    const dir = t.testdir({ "notes.txt": "" });
    await t.rejects(readSavedEnvironment(new LocalStore(dir), prod), {
      name: "QuickstartUsageError",
      message: /is not an Infrascan store/,
    });
  },
);

t.test("hasCredentialFlags", async (t) => {
  t.notOk(hasCredentialFlags(noFlags));
  t.notOk(hasCredentialFlags({ regions: ["eu-west-1"] }));
  t.ok(hasCredentialFlags({ ...noFlags, profile: "p" }));
  t.ok(hasCredentialFlags({ ...noFlags, roleToAssume: "arn" }));
  t.ok(hasCredentialFlags({ ...noFlags, credentialSource: "default" }));
});
