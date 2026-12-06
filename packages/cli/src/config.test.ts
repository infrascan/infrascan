import t from "tap";
import { validateConfig, validateEnvironmentFile } from "./config";

t.test(
  "a config is a list of accounts or an object holding them",
  async (t) => {
    const accounts = [{ profile: "prod-admin", regions: ["eu-west-1"] }];
    t.same(validateConfig(accounts), accounts);
    t.same(validateConfig({ accounts }), accounts);
    t.same(
      validateConfig({ name: "prod", accounts }),
      accounts,
      "an environment.json",
    );
  },
);

t.test("config problems name the account and field", async (t) => {
  t.throws(() => validateConfig([{ regoins: [] }]), {
    message: 'Account 1: Unknown key: "regoins"',
  });
  t.throws(() => validateConfig({ accounts: [{}, { profile: 7 }] }), {
    message: 'Account 2, "profile": Expected a profile name',
  });
  t.throws(() => validateConfig({ accounts: 7 }), {
    message: "Expected a list of accounts",
  });
  t.throws(() => validateConfig("prod"), {
    message: /Expected the config to be a list of accounts/,
  });
});

t.test("an environment.json needs its name", async (t) => {
  t.same(validateEnvironmentFile({ name: "prod", accounts: [] }), {
    name: "prod",
    accounts: [],
  });
  t.throws(() => validateEnvironmentFile({ accounts: [] }), {
    message: '"name": Expected the environment name',
  });
  t.throws(() => validateEnvironmentFile([]), {
    message: /Expected an object with "name" and "accounts"/,
  });
});
