---
"@infrascan/cli": minor
---

`quickstart --env <name>` now scans an environment already saved in the store with its saved accounts, instead of running through setup again. This works without a terminal, and `--region` replaces the saved regions for that run. Passing `--config` or a credential flag keeps the previous behaviour.
