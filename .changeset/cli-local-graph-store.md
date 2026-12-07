---
"@infrascan/cli": minor
---

Keep scans in a local graph store, `~/.infrascan/store`: a directory of environments, each holding immutable snapshots with both graphs and a manifest. Every command that uses it takes `--store <path>` to use a store elsewhere.

- `infrascan quickstart` saves every run into the store as a new snapshot of an environment, named with `--env`, prompted for (offering `default`), or `default` without a terminal. A new environment's accounts are saved in its `environment.json`; an existing environment is reused when it lists the same accounts and is never overwritten. The run reports the environment, snapshot id and graph paths.
- `infrascan scan --env <name>` scans an environment saved in the store and writes a new snapshot of it. It can't be combined with `--config` or `--output`.
- `infrascan mcp` serves the store, `~/.infrascan/store` by default or the one given with `--store`, so it needs no flags. New scans are served without restarting it. A `--store` path that doesn't exist, or isn't an Infrascan store, is refused at startup.
- `scan --config` and `quickstart --config` also accept `{ "accounts": [...] }`, the format of `environment.json`.

**Breaking:** `infrascan mcp --input` is removed: scan into the store with `quickstart` or `scan --env`, and point MCP clients at `infrascan mcp`. `infrascan quickstart -o` is removed, as its graph files now live in the snapshot, and quickstart no longer offers to save the environment to a config file.
