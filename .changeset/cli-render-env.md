---
"@infrascan/cli": minor
---

`infrascan render --env <environment>` renders the newest snapshot of an environment in the store, so viewing a scan no longer needs the path to its `graph.json`. Like the other store commands it takes `--store` to read a store somewhere else. quickstart's next steps now suggest `render --env`.

**Breaking:** `infrascan render --input` is removed, and `--env` is required: render reads only from the store. Scan into the store with `quickstart` or `scan --env`; to view a `graph.json` from the `graph` command, paste it into render.infrascan.io.
