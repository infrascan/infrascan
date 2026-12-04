---
"@infrascan/sdk": minor
---

Add a `signal` option to `performScan` and `generateGraph`. Aborting it stops the scan or graph build at the next step (region, service, getter or IAM role lookup) and rejects with the signal's reason. An aborted scan saves no further state.
