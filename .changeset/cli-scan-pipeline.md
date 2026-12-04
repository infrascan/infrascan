---
"@infrascan/cli": patch
---

Move quickstart's account scanning into a reusable, non-interactive `scanAccounts`, and resolving accounts from a scan config into `accountsFromScanConfig`. Quickstart behaves as before, except that an environment file using unset environment credentials now names the account: `env.json: Account 2 uses environment credentials, …`.
