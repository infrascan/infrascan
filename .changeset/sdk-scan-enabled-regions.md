---
"@infrascan/sdk": patch
"@infrascan/cli": patch
---

Scans only cover regions enabled for the account: regions that need no opt-in, and opt-in regions the account has opted into. Previously a scan without a region list also tried opt-in regions the account hadn't enabled, and failed on them. A requested region that isn't enabled is now skipped, and `infrascan quickstart` reports it as "unknown or not enabled".
