---
"@infrascan/cli": minor
---

`infrascan quickstart` can build an environment of several accounts interactively. After each account it asks whether to add another, then offers to save the environment in the scan config format for `quickstart -c` and `scan -c`. The scan config accepts `"credentialSource": "env"` for accounts that use environment-variable credentials.
