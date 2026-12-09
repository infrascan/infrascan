---
"@infrascan/cli": minor
---

Add an `env` command to manage the environments in the store: `env list` lists them, `env get <environment>` shows an environment's accounts and snapshots, and `env rm <environment>` deletes one, asking first when it holds snapshots unless `--yes` is passed. Each takes `--store`.
