---
"@infrascan/cli": minor
---

`infrascan quickstart` needs a terminal unless it's given an environment file with `--config`, and exits with an error otherwise. Without a terminal (e.g. in CI), pass `--config`, or use `infrascan scan` and `infrascan graph`.
