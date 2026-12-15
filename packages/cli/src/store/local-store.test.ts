import {
  existsSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import t from "tap";
import { LocalStore, STORE_VERSION } from "./local-store";
import {
  environmentOfSnapshot,
  isEnvironmentName,
  isoSeconds,
  snapshotId,
} from "./names";
import { SnapshotClaimedError, SnapshotWriteError } from "../errors";
import { writeSnapshot } from "./write-snapshot";

const informational = {
  nodes: [
    {
      $graph: {
        id: "arn:a",
        label: "api",
        nodeType: "generic",
        nodeClass: "visual",
      },
      resource: { id: "arn:a", name: "api", category: "compute" },
    },
  ],
  edges: [],
} as never;

const scans = [
  {
    account: "123456789012",
    regions: ["eu-west-1"],
    defaultRegion: "eu-west-1",
  },
];

const contents = async () => ({ scans, graph: [{ data: {} }], informational });

/** A clock returning each time in turn, then repeating the last. */
function clock(...times: string[]) {
  let i = 0;
  return () => new Date(times[Math.min(i++, times.length - 1)]);
}

function quietStore(root: string) {
  const warnings: string[] = [];
  return {
    store: new LocalStore(root, (message) => warnings.push(message)),
    warnings,
  };
}

t.test("naming rules", async (t) => {
  for (const name of ["prod", "staging-eu", "a", "a1", "x".repeat(64)]) {
    t.ok(isEnvironmentName(name), `${name} is valid`);
  }
  for (const name of [
    "",
    "Prod",
    "-prod",
    "prod-",
    "prod_eu",
    "../prod",
    "x".repeat(65),
  ]) {
    t.notOk(isEnvironmentName(name), `${JSON.stringify(name)} is invalid`);
  }

  t.equal(environmentOfSnapshot("staging-eu-20261204110000"), "staging-eu");
  t.equal(environmentOfSnapshot("prod-2026120411000"), undefined, "13 digits");
  t.equal(environmentOfSnapshot("prod20261204110000"), undefined, "no hyphen");
  t.equal(environmentOfSnapshot("../prod-20261204110000"), undefined);
  t.equal(environmentOfSnapshot("Prod-20261204110000"), undefined);

  const started = new Date("2026-12-05T14:30:12.987Z");
  t.equal(snapshotId("prod", started), "prod-20261205143012");
  t.equal(isoSeconds(started), "2026-12-05T14:30:12Z");
});

t.test("the read rules for the store root", async (t) => {
  const dir = t.testdir({
    empty: {},
    dotfiles: { ".DS_Store": "" },
    home: { "notes.txt": "hi" },
    newer: { "store.json": JSON.stringify({ version: STORE_VERSION + 1 }) },
    garbled: { "store.json": "{" },
    unversioned: { "store.json": "{}" },
    store: { "store.json": JSON.stringify({ version: 1 }) },
  });
  const at = (name: string) => new LocalStore(join(dir, name));

  t.equal(await at("missing").check(), "missing");
  t.equal(await at("empty").check(), "empty");
  t.equal(await at("dotfiles").check(), "empty", "dotfiles are ignored");
  t.equal(await at("store").check(), "store");
  await t.rejects(at("home").check(), /is not an Infrascan store/);
  await t.rejects(at("newer").check(), /Upgrade Infrascan/);
  await t.rejects(at("garbled").check(), /Could not read/);
  await t.rejects(at("unversioned").check(), /not an Infrascan store marker/);

  t.same(await at("missing").list(), [], "a missing root is an empty store");
  t.same(await at("empty").list(), []);
  t.equal(await at("missing").get("prod-20261205143012"), undefined);
  await t.rejects(at("home").list(), /is not an Infrascan store/);
  t.notOk(existsSync(join(dir, "missing")), "reads create nothing");
});

t.test(
  "initialise creates the root with mode 0700 and store.json",
  async (t) => {
    const root = join(t.testdir({}), "nested", "store");
    const store = new LocalStore(root);
    await store.initialise();
    await store.initialise();

    t.same(JSON.parse(readFileSync(join(root, "store.json"), "utf8")), {
      version: STORE_VERSION,
    });
    if (process.platform !== "win32") {
      t.equal(statSync(root).mode & 0o777, 0o700);
    }
  },
);

t.test("environments are created once and checked on read", async (t) => {
  const root = t.testdir({});
  const store = new LocalStore(root);
  const accounts = [{ profile: "prod-admin", regions: ["eu-west-1"] }];

  t.equal(await store.readEnvironment("prod"), undefined);
  await store.createEnvironment({ name: "prod", accounts });
  t.same(await store.readEnvironment("prod"), { name: "prod", accounts });
  await t.rejects(
    store.createEnvironment({ name: "prod", accounts: [] }),
    { name: "EnvironmentExistsError" },
    "never overwrites",
  );
  const kept = await store.readEnvironment("prod");
  t.same(kept?.accounts, accounts, "the first file is kept");
  await t.rejects(store.readEnvironment("../etc"), /not a valid environment/);
});

t.test("views are read from an environment's views.json", async (t) => {
  const views = [
    {
      name: "quiet",
      description: "functions collapsed",
      version: 1,
      translations: [
        {
          type: "reduce",
          rule: { id: "fns", service: "lambda", glob: "fn-*" },
        },
      ],
    },
  ];
  const root = t.testdir({
    "store.json": JSON.stringify({ version: 1 }),
    prod: { "views.json": JSON.stringify({ views }) },
    staging: {},
    broken: { "views.json": "{" },
    invalid: { "views.json": JSON.stringify({ views: [{ name: "x" }] }) },
  });
  const store = new LocalStore(root);

  t.same(await store.readViews("prod"), views);
  t.same(await store.readViews("staging"), [], "no views.json, no views");
  await t.rejects(
    store.readViews("broken"),
    /Could not read .*broken.views\.json/,
  );
  await t.rejects(
    store.readViews("invalid"),
    /invalid.views\.json is invalid:\n.*translations/s,
  );
  await t.rejects(store.readViews("../etc"), /not a valid environment/);
});

t.test("views are written to an environment's views.json", async (t) => {
  const root = t.testdir({
    "store.json": JSON.stringify({ version: 1 }),
    prod: { "views.json": JSON.stringify({ views: [] }) },
  });
  const store = new LocalStore(root);
  const views = [
    {
      name: "quiet",
      description: "functions collapsed",
      version: 1,
      translations: [
        {
          type: "reduce" as const,
          rule: { id: "fns", service: "lambda", glob: "fn-*" },
        },
      ],
    },
  ];

  await store.writeViews("prod", views);
  t.same(await store.readViews("prod"), views);
  t.same(readdirSync(join(root, "prod")), ["views.json"], "no file left over");
  await t.rejects(store.writeViews("../etc", views), /not a valid environment/);
});

t.test(
  "an environment.json naming another environment is refused",
  async (t) => {
    const root = t.testdir({
      "store.json": JSON.stringify({ version: 1 }),
      prod: {
        "environment.json": JSON.stringify({ name: "staging", accounts: [] }),
      },
      bad: { "environment.json": JSON.stringify({ name: "bad", accounts: 7 }) },
    });
    const store = new LocalStore(root);
    await t.rejects(
      store.readEnvironment("prod"),
      /names the environment "staging", but its folder is prod/,
    );
    await t.rejects(
      store.readEnvironment("bad"),
      /Expected a list of accounts/,
    );
  },
);

t.test(
  "writeSnapshot commits a snapshot readers can list and get",
  async (t) => {
    const root = t.testdir({});
    const store = new LocalStore(root);
    let scanDirectory = "";

    const { ref, directory } = await writeSnapshot(
      store,
      "prod",
      async (dir) => {
        scanDirectory = dir;
        t.ok(existsSync(dir), "scans into a temp directory");
        t.same(await store.list(), [], "invisible until committed");
        return contents();
      },
      clock("2026-12-05T14:30:12.500Z", "2026-12-05T14:41:57.100Z"),
    );

    t.same(ref, {
      id: "prod-20261205143012",
      environment: "prod",
      startedAt: "2026-12-05T14:30:12Z",
      completedAt: "2026-12-05T14:41:57Z",
      scans,
    });
    t.equal(directory, join(root, "prod", "snapshots", "prod-20261205143012"));
    t.same(readdirSync(directory).sort(), [
      "graph.informational.json",
      "graph.json",
      "snapshot.json",
    ]);
    t.notOk(existsSync(scanDirectory), "the temp directory is deleted");
    t.same(await store.list(), [ref]);
    t.same(await store.get(ref.id), informational);
  },
);

t.test(
  "a scan starting in the same second fails before scanning",
  async (t) => {
    const store = new LocalStore(t.testdir({}));
    const now = clock("2026-12-05T14:30:12Z");
    await writeSnapshot(store, "prod", contents, now);

    let scanned = false;
    await t.rejects(
      writeSnapshot(
        store,
        "prod",
        async () => {
          scanned = true;
          return contents();
        },
        now,
      ),
      SnapshotClaimedError,
    );
    t.notOk(scanned);
    const refs = await store.list();
    t.equal(refs.length, 1);
  },
);

t.test(
  "a failed scan removes its claim and keeps its temp directory",
  async (t) => {
    const store = new LocalStore(t.testdir({}));
    let scanDirectory = "";
    const failure = writeSnapshot(
      store,
      "prod",
      async (dir) => {
        scanDirectory = dir;
        throw new Error("throttled");
      },
      clock("2026-12-05T14:30:12Z"),
    );

    await t.rejects(failure, SnapshotWriteError);
    const err = (await failure.catch((e) => e)) as SnapshotWriteError;
    t.match(err.message, /throttled/);
    t.equal(err.scanDirectory, scanDirectory);
    t.ok(existsSync(scanDirectory), "kept for debugging");
    t.notOk(
      existsSync(store.snapshotDirectory("prod-20261205143012")),
      "the claim is removed",
    );
    t.same(await store.list(), []);
  },
);

t.test(
  "list reads a committed snapshot's manifest once, and follows the folder",
  async (t) => {
    const store = new LocalStore(t.testdir({}));
    const first = await writeSnapshot(
      store,
      "prod",
      contents,
      clock("2026-12-05T14:30:12Z"),
    );
    const listed = await store.list();
    t.same(listed, [first.ref]);

    // A committed snapshot never changes, so its manifest is not read again.
    writeFileSync(join(first.directory, "snapshot.json"), "not a manifest");
    listed[0].environment = "changed by the caller";
    t.same(await store.list(), [first.ref]);

    const second = await writeSnapshot(
      store,
      "prod",
      contents,
      clock("2026-12-06T09:00:00Z"),
    );
    t.same(await store.list(), [first.ref, second.ref], "a new snapshot");
    t.same(await store.latestSnapshot("prod"), second.ref);

    rmSync(first.directory, { recursive: true });
    t.same(await store.list(), [second.ref], "a deleted snapshot");
    await store.removeEnvironment("prod");
    t.same(await store.list(), []);
  },
);

t.test(
  "list and get only trust snapshots whose manifest matches",
  async (t) => {
    const manifest = (id: string, environment: string) =>
      JSON.stringify({
        id,
        environment,
        startedAt: "2026-12-05T14:30:12Z",
        completedAt: "2026-12-05T14:41:57Z",
        scans: [],
      });
    const graph = JSON.stringify(informational);
    const root = t.testdir({
      "store.json": JSON.stringify({ version: 1 }),
      "not-an-env.txt": "",
      Upper: { snapshots: {} },
      prod: {
        snapshots: {
          "prod-20261205143012": {
            "snapshot.json": manifest("prod-20261205143012", "prod"),
            "graph.informational.json": graph,
          },
          "prod-20261206000000": {}, // claimed, never committed
          "prod-20261207000000": {
            "snapshot.json": manifest("prod-20261201000000", "prod"),
          },
          "prod-20261208000000": { "snapshot.json": "{" },
          "staging-20261205143012": {
            "snapshot.json": manifest("staging-20261205143012", "staging"),
          },
          notes: {},
        },
      },
      staging: { "environment.json": "{}" }, // no snapshots yet
    });
    const { store, warnings } = quietStore(root);

    const refs = await store.list();
    t.same(
      refs.map((ref) => ref.id),
      ["prod-20261205143012"],
    );
    t.equal(warnings.length, 2, "corrupt manifests are warned about");
    t.match(warnings.join("\n"), /prod-20261207000000.*corrupt/);
    t.match(warnings.join("\n"), /prod-20261208000000/);

    t.same(await store.get("prod-20261205143012"), informational);
    t.equal(await store.get("prod-20261206000000"), undefined, "uncommitted");
    t.equal(await store.get("prod-20991231000000"), undefined, "unknown");
    t.equal(await store.get("../prod-20261205143012"), undefined, "traversal");
    t.equal(await store.get("prod"), undefined, "not an id");
    await t.rejects(store.get("prod-20261207000000"), /is corrupt: its id is/);
  },
);
