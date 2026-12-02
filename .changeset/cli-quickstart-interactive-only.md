---
"@infrascan/cli": minor
---

`infrascan quickstart` needs a terminal and exits with an error without one. Use `infrascan scan` and `infrascan graph` to scan outside of a terminal (e.g. in CI). Adding accounts to an environment, and saving it, is only offered when quickstart is run without any account flags.
